import type { CharacterRole, GameItem, PlayerStatus } from "./game";

export type GameMode = "guided" | "ai";
export type AutomaticStage = "night_actions" | "day_dice" | "shopping" | "discussion" | "voting" | "finished";

export interface RuntimePlayer {
  id: string;
  name: string;
  role: CharacterRole;
  status: PlayerStatus;
  coins: number;
  item: GameItem | null;
  handcuffed: boolean;
  actedThisNight: boolean;
  usedItemThisTurn: boolean;
}

export interface Vote {
  voterId: string;
  targetId: string;
}

export interface VoteResult {
  valid: boolean;
  reason?: string;
  eliminatedPlayerId: string | null;
  tiedPlayerIds: string[];
  counts: Record<string, number>;
  heroesWin: boolean;
}

export interface NightAction {
  playerId: string;
  targetId?: string;
  kind: "attack" | "ability" | "pass";
  submittedAt: number;
}

export const ITEM_PRICE = 3;
export const MAX_COINS = 5;
export const VOTE_PRICE = 1;
export const MIN_VOTES = 3;
export const HANDCUFF_RELEASE_PRICE = 5;

export function rollD4(random: () => number = Math.random): number {
  return Math.floor(Math.min(0.999999999, Math.max(0, random())) * 4) + 1;
}

export function awardRollCoins(coins: number, roll: number): number {
  if (!Number.isInteger(roll) || roll < 1 || roll > 4) throw new Error("A rolagem precisa ser de 1 a 4.");
  if (!Number.isFinite(coins)) throw new Error("Saldo de moedas inválido.");
  return Math.min(MAX_COINS, Math.max(0, coins) + roll);
}

export function buyItem(player: RuntimePlayer, item: GameItem, availableItems: GameItem[]): RuntimePlayer {
  if (player.status !== "alive") throw new Error("Personagens mortos não podem comprar.");
  if (player.handcuffed) throw new Error("Você está algemado e não pode comprar.");
  if (!availableItems.includes(item)) throw new Error("Este item não está disponível nesta partida.");
  if (player.coins < ITEM_PRICE) throw new Error("Você precisa de 3 moedas para comprar.");
  if (player.item) throw new Error("Você já possui um item. Devolva o atual antes de comprar outro.");
  return { ...player, coins: player.coins - ITEM_PRICE, item };
}

/** Devolve o item atual ao baralho e concede 3 moedas; a nova compra é uma ação separada. */
export function exchangeItem(player: RuntimePlayer): RuntimePlayer {
  if (player.status !== "alive") throw new Error("Personagens mortos não podem trocar itens.");
  if (player.handcuffed) throw new Error("Você está algemado e não pode trocar itens.");
  if (!player.item) throw new Error("Você não possui um item para devolver.");
  return { ...player, item: null, coins: Math.min(MAX_COINS, player.coins + ITEM_PRICE), usedItemThisTurn: player.usedItemThisTurn };
}

export function releaseHandcuffs(player: RuntimePlayer, payerCoins: number): { player: RuntimePlayer; payerCoins: number } {
  if (!player.handcuffed) throw new Error("Este jogador não está algemado.");
  if (payerCoins < HANDCUFF_RELEASE_PRICE) throw new Error("São necessárias 5 moedas para libertar.");
  return { player: { ...player, handcuffed: false }, payerCoins: payerCoins - HANDCUFF_RELEASE_PRICE };
}

export function canTakeTurn(player: RuntimePlayer): boolean {
  return player.status === "alive" && !player.handcuffed;
}

export function canUseItem(player: RuntimePlayer): boolean {
  return canTakeTurn(player) && Boolean(player.item) && !player.usedItemThisTurn;
}

export function markItemUsed(player: RuntimePlayer): RuntimePlayer {
  if (!canUseItem(player)) throw new Error("Você não pode utilizar um item neste turno.");
  return { ...player, item: null, usedItemThisTurn: true };
}

export function resolveVote(players: RuntimePlayer[], votes: Vote[]): VoteResult {
  const alive = new Set(players.filter((player) => player.status === "alive" && !player.handcuffed).map((player) => player.id));
  // Um jogador só pode contar uma vez, mesmo que uma chamada malformada traga votos repetidos.
  const byVoter = new Map<string, Vote>();
  for (const vote of votes) {
    if (alive.has(vote.voterId) && alive.has(vote.targetId) && vote.voterId !== vote.targetId && !byVoter.has(vote.voterId)) {
      byVoter.set(vote.voterId, vote);
    }
  }
  const validVotes = [...byVoter.values()];
  const uniqueVoters = new Set(validVotes.map((vote) => vote.voterId));
  const counts: Record<string, number> = {};
  for (const vote of validVotes) counts[vote.targetId] = (counts[vote.targetId] ?? 0) + 1;

  if (uniqueVoters.size < MIN_VOTES) {
    return { valid: false, reason: "A votação precisa de pelo menos 3 votos válidos.", eliminatedPlayerId: null, tiedPlayerIds: [], counts, heroesWin: false };
  }

  const highest = Math.max(...Object.values(counts), 0);
  const tiedPlayerIds = Object.keys(counts).filter((id) => counts[id] === highest);
  if (tiedPlayerIds.length !== 1 || highest === 0) {
    return { valid: true, reason: "Empate: ninguém foi eliminado.", eliminatedPlayerId: null, tiedPlayerIds, counts, heroesWin: false };
  }

  const eliminatedPlayerId = tiedPlayerIds[0];
  const eliminated = players.find((player) => player.id === eliminatedPlayerId);
  return {
    valid: true,
    eliminatedPlayerId,
    tiedPlayerIds: [],
    counts,
    heroesWin: eliminated?.role === "devil",
  };
}

/** Uma votação cobra uma moeda de cada votante; votos inválidos não são cobrados. */
export function chargeValidVotes(players: RuntimePlayer[], votes: Vote[]): RuntimePlayer[] {
  const alive = new Set(players.filter((player) => player.status === "alive" && !player.handcuffed).map((player) => player.id));
  const validVoters = new Set<string>();
  for (const vote of votes) {
    if (alive.has(vote.voterId) && alive.has(vote.targetId) && vote.voterId !== vote.targetId) validVoters.add(vote.voterId);
  }
  return players.map((player) => validVoters.has(player.id)
    ? { ...player, coins: Math.max(0, player.coins - VOTE_PRICE) }
    : player);
}

/** Ações noturnas individuais → dados → compras → discussão → votação → nova noite. */
export function nextAutomaticStage(stage: AutomaticStage): AutomaticStage {
  const next: Record<AutomaticStage, AutomaticStage> = {
    night_actions: "day_dice",
    day_dice: "shopping",
    shopping: "discussion",
    discussion: "voting",
    voting: "night_actions",
    finished: "finished",
  };
  return next[stage];
}

export function getNightTurnOrder(players: RuntimePlayer[]): string[] {
  return players.filter((player) => canTakeTurn(player)).map((player) => player.id);
}

export function nextNightActor(players: RuntimePlayer[], actions: NightAction[]): string | null {
  const completed = new Set(actions.map((action) => action.playerId));
  return getNightTurnOrder(players).find((id) => !completed.has(id)) ?? null;
}

/** Efeitos individuais só serão adicionados quando a regra oficial de cada personagem estiver definida. */
export const CHARACTER_ABILITY_SUPPORT: Partial<Record<CharacterRole, "target" | "self" | "special">> = {
  devil: "target",
  worshipper: "special",
  angel: "target",
  fortune_teller: "target",
  soldier: "target",
  hunter: "target",
  king: "special",
  joker: "special",
  hermit: "self",
  necromancer: "special",
  skeleton: "special",
  mimic: "special",
  peasant: "self",
};
