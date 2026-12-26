import {
  collection, deleteDoc, doc, getDoc, getDocs, getFirestore, onSnapshot, orderBy, query,
  runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch, type Transaction,
} from "firebase/firestore";
import { drawItem } from "../domain/itemCards";
import type { User } from "firebase/auth";
import { auth } from "./firebase";
import type { GameItem, GameMode, GamePhase, AutomaticStage, GuidedStage } from "../domain/game";
import type { PlayableRole } from "../domain/deck";
import { resolveVote } from "../domain/gameplay";
import { isVillain, winnerOf } from "../domain/night";

export interface RoomInfo {
  masterId: string;
  masterName: string;
  phase: GamePhase;
  round: number;
  mode?: GameMode;
  automaticStage?: AutomaticStage | null;
  guidedStage?: GuidedStage;
  enabledItems?: GameItem[];
  votingClosed?: boolean;
  discussionStartedAt?: { toMillis?: () => number } | number | null;
  winner?: "heroes" | "villains" | null;
  discussionMinutes?: number;
  announcement?: { round: number; text: string };
  startRequest?: { counts: Record<string, number> };
  stageEndsAt?: number;
  lastAction?: { actionId: string; type: "death"; targetId: string; targetName: string; round: number };
}

export interface RoomPlayer {
  id: string;
  name: string;
  coins?: number;
  status?: "alive" | "dead";
  revivedRound?: number | null;
  handcuffed?: boolean;
  diceRoll?: number | null;
  diceRound?: number | null;
}

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function db() {
  if (!auth) throw new Error("O Firebase ainda não foi configurado neste ambiente.");
  return getFirestore(auth.app);
}

const roomRef = (code: string) => doc(db(), "rooms", code);
const playerRef = (code: string, uid: string) => doc(db(), "rooms", code, "players", uid);
const inventoryRef = (code: string, uid: string) => doc(db(), "rooms", code, "inventory", uid);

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
    coins: 0, status: "alive", handcuffed: false,
  });
}

export function removePlayer(code: string, uid: string): Promise<void> {
  return deleteDoc(playerRef(code, uid));
}

export function setPhase(code: string, phase: GamePhase, round: number): Promise<void> {
  return updateDoc(roomRef(code), { phase, round });
}

export function setGuidedProgress(code: string, phase: GamePhase, round: number, guidedStage: GuidedStage): Promise<void> {
  return updateDoc(roomRef(code), { phase, round, guidedStage, ...(phase === "judgment" ? { votingClosed: false } : {}),
    ...(guidedStage === "shopping_discussion" ? { discussionStartedAt: serverTimestamp() } : {}) });
}

export function startGame(
  code: string,
  roles: Record<string, PlayableRole>,
  master: { id: string },
  enabledItems: GameItem[],
  names: Record<string, string>,
  discussionMinutes: number,
): Promise<void> {
  const batch = writeBatch(db());
  for (const [uid, role] of Object.entries(roles)) {
    batch.set(doc(db(), "rooms", code, "roles", uid), { role });
    batch.set(inventoryRef(code, uid), { item: null });
  }
  // Diabo e Adorador sempre sabem quem é o outro.
  batch.set(doc(db(), "rooms", code, "team", "evil"), {
    members: Object.entries(roles).filter(([, role]) => isVillain(role))
      .map(([id, role]) => ({ id, role, name: names[id] ?? "Jogador" })),
  });
  // Se o Mestre tinha entrado como jogador numa tentativa no modo IA, sai da lista.
  batch.delete(playerRef(code, master.id));
  batch.update(roomRef(code), {
    phase: "day",
    round: 1,
    mode: "guided",
    automaticStage: null,
    guidedStage: "day_dice",
    enabledItems,
    discussionMinutes,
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
    revivedRound: typeof item.data().revivedRound === "number" ? item.data().revivedRound : null,
    handcuffed: item.data().handcuffed === true,
    diceRoll: typeof item.data().diceRoll === "number" ? item.data().diceRoll : null,
    diceRound: typeof item.data().diceRound === "number" ? item.data().diceRound : null,
  }))), onError);
}

export function roomErrorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  if (code === "permission-denied") return "Sem permissão. As regras atuais do Firestore ainda precisam aceitar os novos dados da partida.";
  if (code) return `Não foi possível acessar o banco de dados. (${code})`;
  return error instanceof Error ? error.message : "Não foi possível concluir. Tente novamente.";
}


// A rolagem e o crédito são atômicos e limitados a uma vez por rodada.
// A aleatoriedade é gerada no cliente nesta versão; migrar para backend confiável antes de partidas competitivas.
export async function rollRoomDice(code: string, uid: string): Promise<number> {
  const value = crypto.getRandomValues(new Uint32Array(1))[0] % 4 + 1;
  await runTransaction(db(), async (transaction) => {
    const roomSnapshot = await transaction.get(roomRef(code));
    const playerSnapshot = await transaction.get(playerRef(code, uid));
    if (!roomSnapshot.exists() || !playerSnapshot.exists()) throw new Error("Jogador ou sala não encontrado.");
    const room = roomSnapshot.data() as RoomInfo;
    const player = playerSnapshot.data();
    const diceOpen = room.mode === "ai" ? room.automaticStage === "day_dice" : room.phase === "day" && room.guidedStage === "day_dice";
    const revived = room.phase === "night" && player.revivedRound === room.round;
    // Quem revive rola na própria noite, valendo para o dia seguinte.
    const diceRound = revived ? room.round + 1 : room.round;
    if (!diceOpen && !revived) throw new Error("A etapa de rolagem não está aberta.");
    if (player.status !== "alive" || player.handcuffed) throw new Error("Seu personagem não pode rolar o dado.");
    if (player.diceRound === diceRound) throw new Error("Você já rolou o dado nesta rodada.");
    transaction.update(playerRef(code, uid), {
      coins: Math.min(5, Math.max(0, Number(player.coins ?? 0)) + value),
      diceRoll: value,
      diceRound,
    });
  });
  return value;
}

// Compras e votação são transações atômicas: o saldo e o registro da ação
// são gravados juntos, e as regras do Firestore validam o custo.
async function shopContext(transaction: Transaction, code: string, uid: string) {
  const roomSnapshot = await transaction.get(roomRef(code));
  const playerSnapshot = await transaction.get(playerRef(code, uid));
  const inventorySnapshot = await transaction.get(inventoryRef(code, uid));
  if (!roomSnapshot.exists() || !playerSnapshot.exists() || !inventorySnapshot.exists()) throw new Error("Jogador ou sala não encontrado.");
  const room = roomSnapshot.data() as RoomInfo;
  const player = playerSnapshot.data();
  const open = room.mode === "ai" ? room.automaticStage === "shopping" : room.phase === "day" && room.guidedStage === "shopping_discussion";
  if (!open && !(room.phase === "night" && player.revivedRound === room.round)) throw new Error("O período de compras não está aberto.");
  if (player.status !== "alive" || player.handcuffed) throw new Error("Seu personagem não pode comprar neste momento.");
  return { room, player, item: inventorySnapshot.data().item as GameItem | null };
}

export async function purchaseRoomItem(code: string, uid: string): Promise<void> {
  await runTransaction(db(), async (transaction) => {
    const current = await shopContext(transaction, code, uid);
    if (current.item) throw new Error("Você já possui um item. Devolva-o antes de comprar outro.");
    const item = drawItem(current.room.enabledItems ?? []);
    if (!item) throw new Error("Nenhum item disponível nesta partida.");
    if ((current.player.coins ?? 0) < 3) throw new Error("Você precisa de 3 moedas para comprar.");
    transaction.update(playerRef(code, uid), { coins: current.player.coins - 3 });
    transaction.update(inventoryRef(code, uid), { item });
  });
}

export async function returnRoomItem(code: string, uid: string): Promise<void> {
  await runTransaction(db(), async (transaction) => {
    const current = await shopContext(transaction, code, uid);
    if (!current.item) throw new Error("Você não possui item para devolver.");
    transaction.update(playerRef(code, uid), { coins: Math.min(5, (current.player.coins ?? 0) + 3) });
    transaction.update(inventoryRef(code, uid), { item: null });
  });
}

export interface RoomVote { voterId: string; targetId: string; }
const voteRef = (code: string, uid: string) => doc(db(), "rooms", code, "votes", uid);

export async function castRoomVote(code: string, uid: string, targetId: string): Promise<void> {
  if (uid === targetId) throw new Error("Você não pode votar em si mesmo.");
  await runTransaction(db(), async (transaction) => {
    const roomSnapshot = await transaction.get(roomRef(code));
    const voterSnapshot = await transaction.get(playerRef(code, uid));
    const targetSnapshot = await transaction.get(playerRef(code, targetId));
    const existingVote = await transaction.get(voteRef(code, uid));
    if (!roomSnapshot.exists() || !voterSnapshot.exists() || !targetSnapshot.exists()) throw new Error("Jogador ou sala não encontrado.");
    const room = roomSnapshot.data() as RoomInfo;
    const voter = voterSnapshot.data();
    const target = targetSnapshot.data();
    const votingOpen = room.mode === "ai" ? room.automaticStage === "voting" : room.phase === "judgment";
    if (!votingOpen || room.votingClosed === true) throw new Error("A votação não está aberta ou já foi encerrada.");
    if (existingVote.exists()) throw new Error("Você já votou nesta rodada.");
    if (voter.status !== "alive" || voter.handcuffed) throw new Error("Seu personagem não pode votar.");
    if (target.status !== "alive") throw new Error("Esse personagem não está vivo.");
    if ((voter.coins ?? 0) < 1) throw new Error("Você precisa de 1 moeda para votar.");
    transaction.update(playerRef(code, uid), { coins: voter.coins - 1 });
    transaction.set(voteRef(code, uid), { voterId: uid, targetId, createdAt: serverTimestamp() });
  });
}

export function watchRoomVotes(code: string, onData: (votes: RoomVote[]) => void, onError: (error: unknown) => void) {
  return onSnapshot(collection(db(), "rooms", code, "votes"), (snapshot) => onData(snapshot.docs.map((item) => ({
    voterId: item.id, targetId: item.data().targetId as string,
  }))), onError);
}

export async function resolveRoomVote(code: string): Promise<{ eliminatedName: string | null; winner: "heroes" | "villains" | null; tied: boolean }> {
  // Gerado fora da transação para permanecer estável caso o Firestore repita o callback.
  const actionId = `action-${crypto.randomUUID()}`;
  // Fecha primeiro a votação. Cada envio de voto lê o documento da sala;
  // operações concorrentes serão revalidadas após esse fechamento.
  await runTransaction(db(), async (transaction) => {
    const roomSnapshot = await transaction.get(roomRef(code));
    if (!roomSnapshot.exists()) throw new Error("Sala não encontrada.");
    const room = roomSnapshot.data() as RoomInfo;
    if (room.masterId !== auth?.currentUser?.uid) throw new Error("Somente o Mestre pode concluir a votação.");
    const votingOpen = room.mode === "ai" ? room.automaticStage === "voting" : room.phase === "judgment";
    // Se uma tentativa anterior fechou a votação e falhou durante a apuração,
    // permite retomar a apuração sem reabrir a entrada de novos votos.
    if (!votingOpen && room.votingClosed !== true) throw new Error("A votação não está aberta.");
    if (room.votingClosed !== true) transaction.update(roomRef(code), { votingClosed: true });
  });

  // A listagem ocorre apenas depois do fechamento confirmado.
  const [playersListed, rolesListed, votesListed] = await Promise.all([
    getDocs(collection(db(), "rooms", code, "players")),
    getDocs(collection(db(), "rooms", code, "roles")),
    getDocs(collection(db(), "rooms", code, "votes")),
  ]);
  const resolution = await runTransaction(db(), async (transaction) => {
    const roomSnapshot = await transaction.get(roomRef(code));
    if (!roomSnapshot.exists()) throw new Error("Sala não encontrada.");
    const room = roomSnapshot.data() as RoomInfo;
    if (room.masterId !== auth?.currentUser?.uid) throw new Error("Somente o Mestre pode concluir a votação.");
    if (room.votingClosed !== true) throw new Error("A votação precisa estar fechada para apuração.");

    const [playerSnapshots, roleSnapshots, voteSnapshots] = await Promise.all([
      Promise.all(playersListed.docs.map((item) => transaction.get(item.ref))),
      Promise.all(rolesListed.docs.map((item) => transaction.get(item.ref))),
      Promise.all(votesListed.docs.map((item) => transaction.get(item.ref))),
    ]);
    const roles = Object.fromEntries(roleSnapshots.filter((item) => item.exists()).map((item) => [item.id, item.data().role as PlayableRole]));
    const runtimePlayers = playerSnapshots.filter((item) => item.exists()).map((item) => {
      const data = item.data();
      return {
        id: item.id, name: data.name as string, role: roles[item.id] as PlayableRole,
        status: data.status === "dead" ? "dead" as const : "alive" as const,
        coins: Number(data.coins ?? 0), item: null,
        handcuffed: data.handcuffed === true, actedThisNight: false, usedItemThisTurn: false,
      };
    });
    const votes = voteSnapshots.filter((item) => item.exists()).map((item) => ({ voterId: item.id, targetId: item.data().targetId as string }));
    const result = resolveVote(runtimePlayers, votes);
    if (!result.valid) {
      // Menos de três votos válidos não encerra a votação definitivamente.
      // Reabre para que o Mestre possa aguardar os votos restantes.
      transaction.update(roomRef(code), { votingClosed: false });
      return null;
    }
    let eliminatedName: string | null = null;
    let lastAction: RoomInfo["lastAction"];
    if (result.eliminatedPlayerId) {
      const eliminated = runtimePlayers.find((player) => player.id === result.eliminatedPlayerId);
      eliminatedName = eliminated?.name ?? "Jogador";
      transaction.update(playerRef(code, result.eliminatedPlayerId), { status: "dead", coins: 0, handcuffed: false });
      transaction.update(inventoryRef(code, result.eliminatedPlayerId), { item: null });
      lastAction = {
        actionId,
        type: "death", targetId: result.eliminatedPlayerId, targetName: eliminatedName, round: room.round,
      };
    }
    for (const voteDoc of voteSnapshots) if (voteDoc.exists()) transaction.delete(voteRef(code, voteDoc.id));
    const winner = winnerOf(runtimePlayers.map((player) =>
      player.id === result.eliminatedPlayerId ? { ...player, status: "dead" as const } : player));
    const update = winner
      ? { phase: "finished", automaticStage: "finished", guidedStage: null, votingClosed: true, winner }
      : room.mode === "ai"
        ? { phase: "night", automaticStage: "night_actions", guidedStage: null, votingClosed: false }
        : { phase: "night", guidedStage: null, votingClosed: false };
    transaction.update(roomRef(code), { ...update, ...(lastAction ? { lastAction } : {}) });
    return { eliminatedName, winner, tied: !result.eliminatedPlayerId };
  });
  if (!resolution) throw new Error("A votação precisa de pelo menos 3 votos válidos. Ela foi reaberta.");
  return resolution;
}

/** Modo IA: quem criou a sala entra como jogador e o servidor sorteia as cartas. */
export function requestAiStart(
  code: string,
  master: { id: string; name: string },
  masterJoined: boolean,
  counts: Partial<Record<PlayableRole, number>>,
  enabledItems: GameItem[],
  discussionMinutes: number,
): Promise<void> {
  const batch = writeBatch(db());
  if (!masterJoined) batch.set(playerRef(code, master.id), {
    name: master.name, joinedAt: serverTimestamp(), coins: 0, status: "alive", handcuffed: false,
  });
  batch.update(roomRef(code), { mode: "ai", enabledItems, discussionMinutes, startRequest: { counts } });
  return batch.commit();
}
