import { collection, doc, getDocs, getFirestore, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch, type DocumentData, type Transaction } from "firebase/firestore";
import { auth } from "./firebase";
import { planDawn, planSwap, type NightActionType, type NightPlayer, type NightTurnData } from "../domain/night";
import type { PlayableRole } from "../domain/deck";
import type { GameItem } from "../domain/game";
import { drawPair, pileFrom, type Pile } from "../domain/itemCards";
import { nightLines, swapLines, useLines } from "../domain/history";
import { planUse, type UseKind, type UseRequest } from "../domain/items";

export interface Turn { round: number; state: "open" | "sent" | "done"; action: NightActionType | null; targetId: string | null; role?: PlayableRole; deadline?: number; options?: GameItem[]; }
export interface Inventory { item: GameItem | null; item2?: GameItem | null; bag?: boolean; usedRound?: number; note?: string; kingUsed?: boolean; shieldRound?: number; skipUsed?: boolean; reviveUsed?: boolean; raiseUsed?: boolean; blockUsed?: boolean; }
export interface TeamMember { id: string; name: string; role: PlayableRole; }

const db = () => getFirestore(auth!.app);
const ref = (code: string, group: string, id: string) => doc(db(), "rooms", code, group, id);

export interface LogEntry { id: string; round: number; lines: string[]; }
/** Acrescenta um registro ao histórico, junto da jogada que o gerou. */
export function addLog(transaction: Transaction, code: string, round: number, lines: string[]) {
  if (lines.length) transaction.set(doc(collection(db(), "rooms", code, "log")), { round, at: serverTimestamp(), lines });
}
export const watchLog = (code: string, onData: (entries: LogEntry[]) => void, onError: (error: unknown) => void) =>
  onSnapshot(query(collection(db(), "rooms", code, "log"), orderBy("at")),
    (snapshot) => onData(snapshot.docs.map((item) => ({ id: item.id, ...(item.data() as Omit<LogEntry, "id">) }))), onError);
type Fail = (error: unknown) => void;

/** Um documento (o próprio jogador) ou a coleção inteira (Mestre). */
function watchOwnOrAll<T>(code: string, group: string, uid: string | null, onData: (data: Record<string, T>) => void, onError: Fail) {
  if (uid) return onSnapshot(ref(code, group, uid), (snapshot) => onData(snapshot.exists() ? { [uid]: snapshot.data() as T } : {}), onError);
  return onSnapshot(collection(db(), "rooms", code, group), (snapshot) => onData(Object.fromEntries(snapshot.docs.map((item) => [item.id, item.data() as T]))), onError);
}

export const watchInventory = (code: string, uid: string | null, onData: (data: Record<string, Inventory>) => void, onError: Fail) =>
  watchOwnOrAll<Inventory>(code, "inventory", uid, onData, onError);
export const watchTurns = (code: string, uid: string | null, onData: (data: Record<string, Turn>) => void, onError: Fail) =>
  watchOwnOrAll<Turn>(code, "turns", uid, onData, onError);

/** Só o Diabo, o Adorador e o Mestre conseguem ler. */
export const watchEvilTeam = (code: string, onData: (team: TeamMember[]) => void, onError: Fail) =>
  onSnapshot(ref(code, "team", "evil"), (snapshot) => onData((snapshot.data()?.members ?? []) as TeamMember[]), onError);

export interface Skip { round: number; stage: "discussion" | "voting"; }

export const watchSkips = (code: string, onData: (skips: Record<string, Skip>) => void, onError: Fail) =>
  watchOwnOrAll<Skip>(code, "skips", null, onData, onError);
export const submitSkip = (code: string, uid: string, round: number, stage: Skip["stage"]) =>
  setDoc(ref(code, "skips", uid), { round, stage });

export function callPlayers(code: string, round: number, roles: Record<string, PlayableRole>, acting: string[], companions: string[] = [], pile: Pile = {}): Promise<void> {
  const batch = writeBatch(db());
  for (const uid of acting) batch.set(ref(code, "turns", uid), { round, state: "open", role: roles[uid], action: null, targetId: null, ...(roles[uid] === "hermit" ? { options: drawPair(pile) } : {}) });
  for (const uid of companions) batch.set(ref(code, "turns", uid), { round, state: "done", role: roles[uid], action: "pass", targetId: null });
  return batch.commit();
}

export const submitTurn = (code: string, uid: string, action: NightActionType, targetId: string | null) =>
  updateDoc(ref(code, "turns", uid), { state: "sent", action, targetId });

export const skipTurn = (code: string, uid: string, round: number) =>
  updateDoc(ref(code, "turns", uid), { round, state: "done", action: "pass", targetId: null });

/** Lê a mesa inteira numa transação, para o aparelho do Mestre resolver a noite. */
async function withTable(
  code: string,
  work: (transaction: Transaction, table: { room: DocumentData; players: NightPlayer[]; turns: NightTurnData[]; inventory: Record<string, Inventory>; pile: Pile; pileRef: ReturnType<typeof ref> }) => void,
) {
  const listed = await Promise.all(["players", "roles", "turns", "inventory"].map((group) => getDocs(collection(db(), "rooms", code, group))));
  return runTransaction(db(), async (transaction) => {
    const room = (await transaction.get(doc(db(), "rooms", code))).data();
    const [players, roles, turns, inventory] = await Promise.all(listed.map((snapshot) => Promise.all(snapshot.docs.map((item) => transaction.get(item.ref)))));
    const pileRef = ref(code, "pile", "stock");
    const stored = (await transaction.get(pileRef)).data()?.counts as Pile | undefined;
    if (!room || room.phase !== "night") throw new Error("A noite já terminou.");
    const roleOf = Object.fromEntries(roles.filter((item) => item.exists()).map((item) => [item.id, item.data()!.role as PlayableRole]));
    work(transaction, {
      room, pileRef, pile: stored ?? pileFrom(room.enabledItems),
      players: players.filter((item) => item.exists()).map((item) => ({
        id: item.id, name: String(item.data()!.name ?? "Jogador"), role: roleOf[item.id],
        status: item.data()!.status === "dead" ? "dead" : "alive",
        coins: Number(item.data()!.coins ?? 0), handcuffed: item.data()!.handcuffed === true, handcuffedRound: item.data()!.handcuffedRound, skeleton: item.data()!.skeleton === true,
      })),
      turns: turns.filter((item) => item.exists()).map((item) => ({ id: item.id, ...(item.data() as Turn) })),
      inventory: Object.fromEntries(inventory.filter((item) => item.exists()).map((item) => [item.id, item.data() as Inventory])),
    });
  });
}

/** A troca do Coringa vale na hora. */
export const applySwap = (code: string, jokerId: string) => withTable(code, (transaction, table) => {
  const plan = planSwap({ round: table.room.round, jokerId, players: table.players, turns: table.turns });
  for (const change of plan.writes) {
    const data = plan.callAgain && change.group === "turns" && change.id === jokerId ? { round: 0, state: "done" } : change.data;
    transaction.set(ref(code, change.group, change.id), data, { merge: true });
  }
  transaction.set(ref(code, "team", "evil"), { members: plan.team });
  const blocked = table.turns.some((turn) => turn.round === table.room.round && turn.action === "block" && turn.targetId === jokerId);
  addLog(transaction, code, table.room.round, swapLines(jokerId, table.turns.find((turn) => turn.id === jokerId)?.targetId, table.players, blocked));
});

/** Amanhecer: aplica de uma vez tudo o que foi escolhido na noite. */
export const resolveDawn = (code: string) => withTable(code, (transaction, table) => {
  const plan = planDawn({
    round: table.room.round, actionId: `night-${crypto.randomUUID()}`,
    players: table.players, turns: table.turns, inventory: table.inventory, pile: table.pile,
  });
  const news = (plan.room.announcement as { text: string }).text;
  addLog(transaction, code, table.room.round, [...nightLines(table.room.round, table.turns, table.players), news]);
  if (plan.team) transaction.set(ref(code, "team", "evil"), { members: plan.team });
  if (plan.pile && plan.pile !== table.pile) transaction.set(table.pileRef, { counts: plan.pile });
  for (const change of plan.writes) transaction.update(ref(code, change.group, change.id), change.data);
  transaction.update(doc(db(), "rooms", code), { ...plan.room, guidedStage: plan.winner ? null : "day_dice" });
});

/** Pedido de uso de item: quem aplica é o aparelho do Mestre (guia) ou o servidor (IA). */
export const submitUse = (code: string, uid: string, round: number, item: UseKind, targetId: string, amount?: number) =>
  setDoc(ref(code, "uses", uid), { round, item, targetId, ...(amount ? { amount } : {}) });

/** O jogador acompanha só o próprio pedido, para não mandar outro antes da hora. */
export const watchMyUse = (code: string, uid: string, onData: (pending: boolean) => void, onError: Fail) =>
  onSnapshot(ref(code, "uses", uid), (snapshot) => onData(snapshot.exists()), onError);

export const watchUses = (code: string, onData: (uses: Record<string, Omit<UseRequest, "id">>) => void, onError: Fail) =>
  watchOwnOrAll<Omit<UseRequest, "id">>(code, "uses", null, onData, onError);

export async function applyUse(code: string, userId: string): Promise<void> {
  const listed = await Promise.all(["players", "roles", "inventory"].map((group) => getDocs(collection(db(), "rooms", code, group))));
  await runTransaction(db(), async (transaction) => {
    const room = (await transaction.get(doc(db(), "rooms", code))).data();
    const request = (await transaction.get(ref(code, "uses", userId))).data() as Omit<UseRequest, "id"> | undefined;
    const [players, roles, inventory] = await Promise.all(listed.map((snapshot) => Promise.all(snapshot.docs.map((item) => transaction.get(item.ref)))));
    const pileRef = ref(code, "pile", "stock");
    const stored = (await transaction.get(pileRef)).data()?.counts as Pile | undefined;
    if (!room || !request) return;
    const roleOf = Object.fromEntries(roles.filter((item) => item.exists()).map((item) => [item.id, item.data()!.role as PlayableRole]));
    const table: NightPlayer[] = players.filter((item) => item.exists()).map((item) => ({
        id: item.id, name: String(item.data()!.name ?? "Jogador"), role: roleOf[item.id],
        status: item.data()!.status === "dead" ? "dead" : "alive",
        coins: Number(item.data()!.coins ?? 0), handcuffed: item.data()!.handcuffed === true, handcuffedRound: item.data()!.handcuffedRound, skeleton: item.data()!.skeleton === true,
      }));
    const plan = room.phase !== "day" ? null : planUse({
      round: room.round,
      request: { id: userId, ...request },
      players: table,
      inventory: Object.fromEntries(inventory.filter((item) => item.exists()).map((item) => [item.id, item.data() as Inventory])),
      pile: stored ?? pileFrom(room.enabledItems),
    });
    transaction.delete(ref(code, "uses", userId));
    if (!plan) return;
    addLog(transaction, code, room.round, useLines({ id: userId, ...request }, table, plan));
    if (plan.pile) transaction.set(pileRef, { counts: plan.pile });
    for (const change of plan.writes) transaction.set(ref(code, change.group, change.id), change.data, { merge: true });
    if (!plan.announcement) return;
    transaction.update(doc(db(), "rooms", code), {
      announcement: { round: room.round, text: plan.announcement },
      ...(plan.death ? { lastAction: { actionId: `item-${crypto.randomUUID()}`, type: "death", targetId: plan.death.id, targetName: plan.death.name, round: room.round } } : {}),
      ...(plan.winner ? { phase: "finished", guidedStage: null, winner: plan.winner } : {}),
      ...(plan.judgment ? { phase: "judgment", guidedStage: null, votingClosed: false } : {}),
    });
  });
}

/** Só o Mestre guia enxerga o que resta na pilha. */
export const watchPile = (code: string, onData: (pile: Pile) => void, onError: Fail) =>
  onSnapshot(ref(code, "pile", "stock"), (snapshot) => onData((snapshot.data()?.counts ?? {}) as Pile), onError);
