import type { CharacterRole, PlayerStatus } from "./game";

export type NightActionType = "revive" | "protect" | "shoot" | "kill" | "skip" | "pass";
export type Winner = "heroes" | "villains";

export interface NightPlayer { id: string; role: CharacterRole; status: PlayerStatus; }
export interface NightResult { deaths: string[]; revivedId?: string; usedSkip?: boolean; winner: Winner | null; }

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
}): NightResult {
  const { players, actorId, action, targetId, protectedIds, skipUsed } = input;
  const actor = players.find((player) => player.id === actorId);
  if (!actor || actor.status !== "alive") throw new Error("Esse personagem não pode agir.");
  const target = players.find((player) => player.id === targetId);
  const need = (role: CharacterRole, status: PlayerStatus) => {
    if (actor.role !== role) throw new Error("Essa ação não pertence a este personagem.");
    if (!target || target.status !== status) throw new Error("Alvo inválido.");
    return target;
  };

  const result: NightResult = { deaths: [], winner: null };
  if (action === "revive") result.revivedId = need("angel", "dead").id;
  else if (action === "protect") need("soldier", "alive");
  else if (action === "shoot") {
    const victim = need("hunter", "alive");
    if (victim.id === actorId) throw new Error("Alvo inválido.");
    result.deaths.push(victim.id);
    // Errou o Diabo: o Caçador também morre.
    if (victim.role !== "devil") result.deaths.push(actorId);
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
