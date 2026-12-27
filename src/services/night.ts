import { collection, doc, getDocs, getFirestore, onSnapshot, runTransaction, setDoc, updateDoc, writeBatch, type DocumentData, type Transaction } from "firebase/firestore";
import { auth } from "./firebase";
import { planDawn, planSwap, type NightActionType, type NightPlayer, type NightTurnData } from "../domain/night";
import type { PlayableRole } from "../domain/deck";
import type { GameItem } from "../domain/game";

export interface Turn { round: number; state: "open" | "sent" | "done"; action: NightActionType | null; targetId: string | null; role?: PlayableRole; deadline?: number; }
export interface Inventory { item: GameItem | null; skipUsed?: boolean; reviveUsed?: boolean; }
export interface TeamMember { id: string; name: string; role: PlayableRole; }

const db = () => getFirestore(auth!.app);
const ref = (code: string, group: string, id: string) => doc(db(), "rooms", code, group, id);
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

export function callPlayers(code: string, round: number, roles: Record<string, PlayableRole>, acting: string[], companions: string[] = []): Promise<void> {
  const batch = writeBatch(db());
  for (const uid of acting) batch.set(ref(code, "turns", uid), { round, state: "open", role: roles[uid], action: null, targetId: null });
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
  work: (transaction: Transaction, table: { room: DocumentData; players: NightPlayer[]; turns: NightTurnData[]; inventory: Record<string, Inventory> }) => void,
) {
  const listed = await Promise.all(["players", "roles", "turns", "inventory"].map((group) => getDocs(collection(db(), "rooms", code, group))));
  return runTransaction(db(), async (transaction) => {
    const room = (await transaction.get(doc(db(), "rooms", code))).data();
    const [players, roles, turns, inventory] = await Promise.all(listed.map((snapshot) => Promise.all(snapshot.docs.map((item) => transaction.get(item.ref)))));
    if (!room || room.phase !== "night") throw new Error("A noite já terminou.");
    const roleOf = Object.fromEntries(roles.filter((item) => item.exists()).map((item) => [item.id, item.data()!.role as PlayableRole]));
    work(transaction, {
      room,
      players: players.filter((item) => item.exists()).map((item) => ({
        id: item.id, name: String(item.data()!.name ?? "Jogador"), role: roleOf[item.id],
        status: item.data()!.status === "dead" ? "dead" : "alive",
        coins: Number(item.data()!.coins ?? 0), handcuffed: item.data()!.handcuffed === true,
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
});

/** Amanhecer: aplica de uma vez tudo o que foi escolhido na noite. */
export const resolveDawn = (code: string) => withTable(code, (transaction, table) => {
  const plan = planDawn({
    round: table.room.round, actionId: `night-${crypto.randomUUID()}`,
    players: table.players, turns: table.turns, inventory: table.inventory,
  });
  for (const change of plan.writes) transaction.update(ref(code, change.group, change.id), change.data);
  transaction.update(doc(db(), "rooms", code), { ...plan.room, guidedStage: plan.winner ? null : "day_dice" });
});
