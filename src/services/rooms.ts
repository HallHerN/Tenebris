import {
  collection, deleteDoc, doc, getDoc, getFirestore, onSnapshot, orderBy, query,
  runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import { auth } from "./firebase";
import type { GameItem, GameMode, GamePhase, AutomaticStage } from "../domain/game";
import type { PlayableRole } from "../domain/deck";

export interface RoomInfo {
  masterId: string;
  masterName: string;
  phase: GamePhase;
  round: number;
  mode?: GameMode;
  automaticStage?: AutomaticStage | null;
  enabledItems?: GameItem[];
}

export interface RoomPlayer {
  id: string;
  name: string;
  coins?: number;
  status?: "alive" | "dead";
  item?: string | null;
  handcuffed?: boolean;
}

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function db() {
  if (!auth) throw new Error("O Firebase ainda não foi configurado neste ambiente.");
  return getFirestore(auth.app);
}

const roomRef = (code: string) => doc(db(), "rooms", code);
const playerRef = (code: string, uid: string) => doc(db(), "rooms", code, "players", uid);

export function displayNameOf(user: User): string {
  return (user.displayName || user.email?.split("@")[0] || "Jogador").trim().slice(0, 24);
}

export function normalizeCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

function randomCode(): string {
  const values = crypto.getRandomValues(new Uint32Array(6));
  return Array.from(values, (value) => ALPHABET[value % ALPHABET.length]).join("");
}

export async function createRoom(user: User): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    const created = await runTransaction(db(), async (transaction) => {
      if ((await transaction.get(roomRef(code))).exists()) return false;
      transaction.set(roomRef(code), {
        masterId: user.uid, masterName: displayNameOf(user), phase: "lobby",
        round: 0, createdAt: serverTimestamp(),
      });
      return true;
    });
    if (created) return code;
  }
  throw new Error("Não foi possível gerar um código. Tente novamente.");
}

export async function joinRoom(code: string, user: User): Promise<void> {
  const room = await getDoc(roomRef(code));
  if (!room.exists()) throw new Error("Sala não encontrada. Confira o código.");
  const data = room.data() as RoomInfo;
  if (data.masterId === user.uid) return;
  if ((await getDoc(playerRef(code, user.uid))).exists()) return;
  if (data.phase !== "lobby") throw new Error("A partida desta sala já começou.");
  await setDoc(playerRef(code, user.uid), {
    name: displayNameOf(user), joinedAt: serverTimestamp(),
    coins: 0, status: "alive", item: null, handcuffed: false,
  });
}

export function removePlayer(code: string, uid: string): Promise<void> {
  return deleteDoc(playerRef(code, uid));
}

export function setPhase(code: string, phase: GamePhase, round: number): Promise<void> {
  return updateDoc(roomRef(code), { phase, round });
}

export function startGame(
  code: string,
  roles: Record<string, PlayableRole>,
  mode: GameMode,
  master: { id: string; name: string },
  enabledItems: GameItem[],
): Promise<void> {
  const batch = writeBatch(db());
  for (const [uid, role] of Object.entries(roles)) {
    batch.set(doc(db(), "rooms", code, "roles", uid), { role });
  }
  if (mode === "ai") {
    batch.set(playerRef(code, master.id), {
      name: master.name, joinedAt: serverTimestamp(), coins: 0,
      status: "alive", item: null, handcuffed: false,
    });
  }
  batch.update(roomRef(code), {
    phase: mode === "ai" ? "night" : "day",
    round: 1,
    mode,
    automaticStage: mode === "ai" ? "night_actions" : null,
    enabledItems,
  });
  return batch.commit();
}

export function watchMyRole(code: string, uid: string, onData: (role: PlayableRole | null) => void, onError: (error: unknown) => void) {
  return onSnapshot(doc(db(), "rooms", code, "roles", uid), (snapshot) => onData(snapshot.exists() ? (snapshot.data().role as PlayableRole) : null), onError);
}

export function watchAllRoles(code: string, onData: (roles: Record<string, PlayableRole>) => void, onError: (error: unknown) => void) {
  return onSnapshot(collection(db(), "rooms", code, "roles"), (snapshot) => onData(Object.fromEntries(snapshot.docs.map((item) => [item.id, item.data().role as PlayableRole]))), onError);
}

export function watchRoom(code: string, onData: (room: RoomInfo | null) => void, onError: (error: unknown) => void) {
  return onSnapshot(roomRef(code), (snapshot) => onData(snapshot.exists() ? (snapshot.data() as RoomInfo) : null), onError);
}

export function watchPlayers(code: string, onData: (players: RoomPlayer[]) => void, onError: (error: unknown) => void) {
  const players = query(collection(db(), "rooms", code, "players"), orderBy("joinedAt"));
  return onSnapshot(players, (snapshot) => onData(snapshot.docs.map((item) => ({
    id: item.id, name: item.data().name as string,
    coins: typeof item.data().coins === "number" ? item.data().coins : 0,
    status: item.data().status === "dead" ? "dead" : "alive",
    item: (item.data().item as string | null) ?? null,
    handcuffed: item.data().handcuffed === true,
  }))), onError);
}

export function roomErrorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  if (code === "permission-denied") return "Sem permissão. As regras atuais do Firestore ainda precisam aceitar os novos dados da partida.";
  if (code) return `Não foi possível acessar o banco de dados. (${code})`;
  return error instanceof Error ? error.message : "Não foi possível concluir. Tente novamente.";
}
