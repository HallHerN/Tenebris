import { collection, doc, getDocs, getFirestore, onSnapshot, runTransaction, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { auth } from "./firebase";
import { planTurn, type NightActionType, type Winner } from "../domain/night";
import type { PlayableRole } from "../domain/deck";
import type { GameItem } from "../domain/game";

export interface Turn { round: number; state: "open" | "sent" | "done"; action: NightActionType | null; targetId: string | null; deadline?: number; }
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

export function callPlayers(code: string, round: number, acting: string[], companions: string[] = []): Promise<void> {
  const batch = writeBatch(db());
  for (const uid of acting) batch.set(ref(code, "turns", uid), { round, state: "open", action: null, targetId: null });
  for (const uid of companions) batch.set(ref(code, "turns", uid), { round, state: "done", action: "pass", targetId: null });
  return batch.commit();
}

export const submitTurn = (code: string, uid: string, action: NightActionType, targetId: string | null) =>
  updateDoc(ref(code, "turns", uid), { state: "sent", action, targetId });

export const skipTurn = (code: string, uid: string, round: number) =>
  setDoc(ref(code, "turns", uid), { round, state: "done", action: "pass", targetId: null });

/** O aparelho do Mestre aplica a ação enviada pelo jogador. */
export async function applyTurn(code: string, actorId: string): Promise<Winner | null> {
  const actionId = `night-${crypto.randomUUID()}`;
  const [playersListed, rolesListed, turnsListed] = await Promise.all(
    ["players", "roles", "turns"].map((group) => getDocs(collection(db(), "rooms", code, group))),
  );
  return runTransaction(db(), async (transaction) => {
    const roomRef = doc(db(), "rooms", code);
    const room = (await transaction.get(roomRef)).data();
    const players = await Promise.all(playersListed.docs.map((item) => transaction.get(item.ref)));
    const roles = Object.fromEntries(rolesListed.docs.map((item) => [item.id, item.data().role as PlayableRole]));
    const turns = await Promise.all(turnsListed.docs.map((item) => transaction.get(item.ref)));
    const turn = turns.find((item) => item.id === actorId)?.data() as Turn | undefined;
    if (!room || room.phase !== "night" || !turn || turn.round !== room.round || turn.state !== "sent" || !turn.action) {
      throw new Error("Não há ação pendente deste jogador.");
    }
    const inventory = (await transaction.get(ref(code, "inventory", actorId))).data();
    const plan = planTurn({
      round: room.round,
      actorId,
      actionId,
      players: players.filter((item) => item.exists()).map((item) => ({
        id: item.id, name: String(item.data()!.name ?? "Jogador"), role: roles[item.id],
        status: item.data()!.status === "dead" ? "dead" : "alive",
        coins: Number(item.data()!.coins ?? 0), handcuffed: item.data()!.handcuffed === true,
      })),
      turns: turns.filter((item) => item.exists()).map((item) => ({ id: item.id, ...(item.data() as Turn) })),
      skipUsed: inventory?.skipUsed === true,
      reviveUsed: inventory?.reviveUsed === true,
    });
    for (const change of plan.writes) transaction.update(ref(code, change.group, change.id), change.data);
    if (Object.keys(plan.room).length) transaction.update(roomRef, plan.room);
    return plan.winner;
  });
}
