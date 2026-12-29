import { winnerOf, type NightPlayer, type Winner } from "./night";
import type { GameItem } from "./game";

/** O que um jogador pede durante o dia: usar o item ou pagar para tirar uma algema. */
export type UseKind = "scythe" | "harp" | "handcuffs" | "key" | "release" | "transfer";
export interface UseRequest { id: string; round: number; item: UseKind; targetId: string; amount?: number; }
export const RELEASE_COST = 4;
export const USABLE_ITEMS: GameItem[] = ["scythe", "harp", "handcuffs", "key"];

export interface Held { item?: GameItem | null; usedRound?: number; }
export interface ItemWrite { group: "players" | "inventory"; id: string; data: Record<string, string | number | boolean | null>; }

export interface UsePlan {
  writes: ItemWrite[];
  announcement: string | null;
  death: NightPlayer | null;
  winner: Winner | null;
}

/** Quem pode ser alvo de cada uso. A Chave vale em algemados (até você) ou para roubar um vivo. */
export function canTarget(kind: UseKind, user: { id: string }, target: { id: string; status: string; handcuffed: boolean }): boolean {
  if (kind === "harp") return target.status === "dead";
  if (target.status !== "alive") return false;
  if (kind === "release") return target.handcuffed;
  if (kind === "transfer") return target.id !== user.id;
  if (kind === "key") return target.handcuffed || target.id !== user.id;
  if (kind === "handcuffs") return target.id !== user.id && !target.handcuffed;
  return target.id !== user.id;
}

/** Devolve null quando o pedido não vale mais (alvo mudou, item já usado etc.). */
export function planUse(input: {
  round: number; request: UseRequest; players: NightPlayer[]; inventory: Record<string, Held | undefined>;
}): UsePlan | null {
  const { round, request, players, inventory } = input;
  const user = players.find((player) => player.id === request.id);
  const target = players.find((player) => player.id === request.targetId);
  const kind = request.item;
  if (!user || !target || request.round !== round || user.status !== "alive" || !canTarget(kind, user, target)) return null;
  // Algemado só consegue se libertar: com a própria Chave ou pagando.
  if (user.handcuffed && !(target.id === user.id && (kind === "key" || kind === "release"))) return null;

  const writes: ItemWrite[] = [];
  const plan: UsePlan = { writes, announcement: null, death: null, winner: null };
  if (kind === "release") {
    if (user.coins < RELEASE_COST) return null;
    writes.push({ group: "players", id: user.id, data: { coins: user.coins - RELEASE_COST } });
    writes.push({ group: "players", id: target.id, data: { handcuffed: false } });
    plan.announcement = `${target.name} foi libertado da algema.`;
    return plan;
  }

  if (kind === "transfer") {
    // Sem passar de 5 moedas em quem recebe (livro, 4.3). Ninguém é avisado: o saldo é público.
    const amount = request.amount ?? 0;
    if (!Number.isInteger(amount) || amount < 1 || amount > user.coins || target.coins + amount > 5) return null;
    writes.push({ group: "players", id: user.id, data: { coins: user.coins - amount } });
    writes.push({ group: "players", id: target.id, data: { coins: target.coins + amount } });
    return plan;
  }

  const held = inventory[user.id];
  if (held?.item !== kind || held.usedRound === round) return null;
  const mine: ItemWrite["data"] = { item: null, usedRound: round };
  writes.push({ group: "inventory", id: user.id, data: mine });

  if (kind === "scythe") {
    writes.push({ group: "players", id: target.id, data: { status: "dead", coins: 0, handcuffed: false } });
    writes.push({ group: "inventory", id: target.id, data: { item: null } });
    plan.death = target;
    plan.announcement = `${target.name} foi morto pela Foice.`;
  } else if (kind === "harp") {
    // Volta sem moedas e sem itens, com as habilidades de novo (livro, 9.2).
    writes.push({ group: "players", id: target.id, data: { status: "alive", coins: 0 } });
    writes.push({ group: "inventory", id: target.id, data: { item: null, skipUsed: false, reviveUsed: false } });
    plan.announcement = `A Harpa tocou: ${target.name} voltou à vida.`;
  } else if (kind === "handcuffs") {
    writes.push({ group: "players", id: target.id, data: { handcuffed: true } });
    plan.announcement = `${target.name} foi algemado.`;
  } else if (target.handcuffed) {
    writes.push({ group: "players", id: target.id, data: { handcuffed: false } });
    mine.item = "handcuffs";
    mine.note = "A Chave abriu a algema, e agora a Algema é sua.";
    plan.announcement = `${target.name} foi libertado da algema.`;
  } else {
    const loot = inventory[target.id]?.item ?? null;
    mine.item = loot;
    mine.note = loot ? `Você roubou o item de ${target.name}.` : `${target.name} não tinha item. A Chave foi gasta.`;
    if (loot) writes.push({ group: "inventory", id: target.id, data: { item: null, note: "Roubaram o seu item." } });
  }
  plan.winner = winnerOf(players.map((player) => ({
    role: player.role,
    status: plan.death?.id === player.id ? "dead" : kind === "harp" && player.id === target.id ? "alive" : player.status,
  })));
  return plan;
}
