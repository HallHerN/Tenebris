import type { CharacterRole, PlayerStatus } from "./game";

export type NightActionType = "revive" | "protect" | "shoot" | "kill" | "skip" | "pass";
export type Winner = "heroes" | "villains";

export interface NightPlayer { id: string; role: CharacterRole; status: PlayerStatus; coins: number; handcuffed: boolean; }
export interface Verdict { hunterId: string; voterIds: string[]; condemned: boolean; }
export interface NightResult { deaths: string[]; revivedId?: string; usedSkip?: boolean; usedRevive?: boolean; verdict?: Verdict; winner: Winner | null; }

/** Votação mínima válida (livro, seção 8). */
const MIN_VOTERS = 3;

export const isVillain = (role?: CharacterRole) => role === "devil" || role === "worshipper";

/** Heróis vencem sem Diabo vivo; vilões vencem quando resta no máximo um herói (livro, 10.2). */
export function winnerOf(players: NightPlayer[]): Winner | null {
  const devils = players.filter((player) => player.role === "devil");
  if (devils.length === 0) return null;
  if (!devils.some((player) => player.status === "alive")) return "heroes";
  return players.filter((player) => player.status === "alive" && !isVillain(player.role)).length <= 1 ? "villains" : null;
}

export function resolveNightAction(input: {
  players: NightPlayer[];
  actorId: string;
  action: NightActionType;
  targetId: string | null;
  protectedIds: string[];
  skipUsed: boolean;
  reviveUsed: boolean;
}): NightResult {
  const { players, actorId, action, targetId, protectedIds, skipUsed, reviveUsed } = input;
  const actor = players.find((player) => player.id === actorId);
  if (!actor || actor.status !== "alive") throw new Error("Esse personagem não pode agir.");
  const target = players.find((player) => player.id === targetId);
  const need = (role: CharacterRole, status: PlayerStatus) => {
    if (actor.role !== role) throw new Error("Essa ação não pertence a este personagem.");
    if (!target || target.status !== status) throw new Error("Alvo inválido.");
    return target;
  };

  const result: NightResult = { deaths: [], winner: null };
  if (action === "revive") {
    if (reviveUsed) throw new Error("O Anjo já usou a ressurreição nesta partida.");
    result.revivedId = need("angel", "dead").id;
    result.usedRevive = true;
  }
  else if (action === "protect") need("soldier", "alive");
  else if (action === "shoot") {
    const victim = need("hunter", "alive");
    if (victim.id === actorId) throw new Error("Alvo inválido.");
    result.deaths.push(victim.id);
    // Errou o Diabo: a vila inteira vota no Caçador, automaticamente.
    if (victim.role !== "devil") {
      const voterIds = players.filter((player) => player.id !== actorId && player.id !== victim.id
        && player.status === "alive" && !player.handcuffed && player.coins >= 1).map((player) => player.id);
      const condemned = voterIds.length >= MIN_VOTERS;
      // Sem votantes suficientes a votação não vale e ninguém é cobrado.
      result.verdict = { hunterId: actorId, voterIds: condemned ? voterIds : [], condemned };
      if (condemned) result.deaths.push(actorId);
    }
  } else if (action === "kill") {
    const victim = need("devil", "alive");
    if (victim.id === actorId) throw new Error("Alvo inválido.");
    if (!protectedIds.includes(victim.id)) result.deaths.push(victim.id);
  } else if (action === "skip") {
    if (actor.role !== "devil" || skipUsed) throw new Error("O Diabo já deixou de matar uma vez nesta partida.");
    result.usedSkip = true;
  }

  const after = players.map((player) => ({
    ...player,
    status: result.deaths.includes(player.id) ? "dead" as const : player.id === result.revivedId ? "alive" as const : player.status,
  }));
  result.winner = winnerOf(after);
  return result;
}

export interface TurnData { round: number; state: "open" | "sent" | "done"; action: NightActionType | null; targetId: string | null; }
export interface TurnWrite { group: "players" | "inventory" | "turns"; id: string; data: Record<string, string | number | boolean | null>; }

/** Tudo o que muda no banco quando a ação de um jogador é aplicada. */
export function planTurn(input: {
  round: number;
  actorId: string;
  actionId: string;
  players: (NightPlayer & { name: string })[];
  turns: (TurnData & { id: string })[];
  skipUsed: boolean;
  reviveUsed: boolean;
}): { writes: TurnWrite[]; room: Record<string, string | number | object>; winner: Winner | null } {
  const { round, actorId, actionId, players, turns, skipUsed, reviveUsed } = input;
  const turn = turns.find((item) => item.id === actorId);
  if (!turn || turn.round !== round || turn.state !== "sent" || !turn.action) throw new Error("Não há ação pendente deste jogador.");
  const result = resolveNightAction({
    players, actorId, action: turn.action, targetId: turn.targetId, skipUsed, reviveUsed,
    protectedIds: turns.filter((item) => item.round === round && item.state === "done" && item.action === "protect" && item.targetId)
      .map((item) => item.targetId!),
  });
  const find = (id?: string) => players.find((player) => player.id === id);
  const writes: TurnWrite[] = [];
  const write = (group: TurnWrite["group"], id: string, data: TurnWrite["data"]) => writes.push({ group, id, data });

  for (const id of result.deaths) {
    write("players", id, { status: "dead", coins: 0, handcuffed: false });
    write("inventory", id, { item: null });
  }
  if (result.revivedId) {
    // Volta sem moedas e sem itens, e recupera as habilidades (livro, 9.2).
    write("players", result.revivedId, { status: "alive", coins: 0, revivedRound: round });
    write("inventory", result.revivedId, { skipUsed: false, reviveUsed: false });
  }
  if (result.usedRevive) write("inventory", actorId, { reviveUsed: true });
  // Julgamento do Caçador: cada votante paga 1 moeda.
  for (const id of result.verdict?.voterIds ?? []) write("players", id, { coins: find(id)!.coins - 1 });
  if (result.usedSkip) write("inventory", actorId, { skipUsed: true });
  write("turns", actorId, { state: "done" });

  const victim = find(result.deaths[0]);
  const hunter = find(result.verdict?.hunterId)?.name;
  const room: Record<string, string | number | object> = {};
  if (result.verdict) room.announcement = {
    round,
    text: result.verdict.condemned
      ? `${hunter} atirou e errou. A vila votou (${result.verdict.voterIds.length} votos) e ele foi executado.`
      : `${hunter} atirou e errou, mas não houve 3 jogadores com moedas para a votação. Ele sobreviveu.`,
  };
  if (victim) room.lastAction = { actionId, type: "death", targetId: victim.id, targetName: victim.name, round };
  if (result.winner) Object.assign(room, { phase: "finished", guidedStage: null, winner: result.winner });
  return { writes, room, winner: result.winner };
}
