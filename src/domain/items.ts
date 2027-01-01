import { canDivine, divination, winnerOf, type NightPlayer, type Winner } from "./night";
import { drawFrom, movePile, NO_ITEMS, slotFor, slotOf, withoutBag, type Pile, type Slots } from "./itemCards";
import { ROLE_LABELS, type CharacterRole, type GameItem } from "./game";

/** O que um jogador pede durante o dia: usar o item ou pagar para tirar uma algema. */
export const BUY_COST = 3;
export type UseKind = "buy" | "scythe" | "harp" | "handcuffs" | "key" | "censer" | "shield" | "coin_bag" | "scales" | "spirit_board" | "king" | "release" | "transfer";
export interface UseRequest { id: string; round: number; item: UseKind; targetId: string; amount?: number; }
export const RELEASE_COST = 4;
export const USABLE_ITEMS: GameItem[] = ["scythe", "harp", "handcuffs", "key", "censer", "shield", "coin_bag", "scales", "spirit_board"];

export interface Held extends Slots { usedRound?: number; kingUsed?: boolean; }
export interface ItemWrite { group: "players" | "inventory"; id: string; data: Record<string, string | number | boolean | null>; }

export interface UsePlan {
  writes: ItemWrite[];
  announcement: string | null;
  death: NightPlayer | null;
  winner: Winner | null;
  /** O Rei se revelou: abre a votação agora. */
  judgment?: boolean;
  /** Pilha de itens depois da jogada, se mudou. */
  pile?: Pile;
}

/** Quem pode ser alvo de cada uso. A Chave vale em algemados (até você) ou para roubar um vivo. */
export function canTarget(kind: UseKind, user: { id: string }, target: { id: string; status: string; handcuffed: boolean; skeleton?: boolean }): boolean {
  if (kind === "harp") return target.status === "dead" && !target.skeleton;
  if (kind === "spirit_board") return target.status === "dead";
  if (target.status !== "alive") return false;
  if (kind === "buy" || kind === "coin_bag" || kind === "king") return target.id === user.id;
  if (kind === "shield") return target.id !== user.id;
  if (kind === "scales") return target.id !== user.id && !target.skeleton;
  if (kind === "release") return target.handcuffed;
  if (kind === "transfer") return target.id !== user.id;
  if (kind === "key") return target.handcuffed || target.id !== user.id;
  if (kind === "handcuffs") return target.id !== user.id && !target.handcuffed;
  return target.id !== user.id;
}

/** Devolve null quando o pedido não vale mais (alvo mudou, item já usado etc.). */
export function planUse(input: {
  round: number; request: UseRequest; players: NightPlayer[]; inventory: Record<string, Held | undefined>;
  /** Pilha de itens da partida e sorteio. */
  pile?: Pile; random?: () => number;
}): UsePlan | null {
  const { round, request, players, inventory, pile = {}, random = Math.random } = input;
  const user = players.find((player) => player.id === request.id);
  // No Incensário o "alvo" é um personagem, não um jogador.
  const target = request.item === "censer" ? user : players.find((player) => player.id === request.targetId);
  const kind = request.item;
  if (!user || !target || request.round !== round || user.status !== "alive" || (kind !== "censer" && !canTarget(kind, user, target))) return null;
  // Algemado só consegue se libertar: com a própria Chave ou pagando.
  // O Esqueleto não usa nem compra item; só mexe com moedas.
  if (user.role === "skeleton" && kind !== "release" && kind !== "transfer") return null;
  // O Diabo algemado não usa item nenhum, nem a Chave em si mesmo.
  if (user.handcuffed && user.role === "devil" && kind !== "release") return null;
  if (user.handcuffed && !(target.id === user.id && (kind === "key" || kind === "release"))) return null;

  const writes: ItemWrite[] = [];
  const plan: UsePlan = { writes, announcement: null, death: null, winner: null };
  if (kind === "king") {
    // Sem votação na 1ª rodada (ainda não há discussão).
    if (user.role !== "king" || round < 2 || inventory[user.id]?.kingUsed) return null;
    writes.push({ group: "inventory", id: user.id, data: { kingUsed: true } });
    plan.judgment = true;
    plan.announcement = `${user.name} revelou ser o Rei e exige um julgamento.`;
    return plan;
  }
  if (kind === "buy") {
    if (user.coins < BUY_COST) return null;
    const mine = inventory[user.id];
    const item = drawFrom(mine?.bag ? withoutBag(pile) : pile, random);
    if (!item) {
      writes.push({ group: "inventory", id: user.id, data: { note: "A pilha de itens acabou. Nada foi cobrado." } });
      return plan;
    }
    writes.push({ group: "players", id: user.id, data: { coins: user.coins - BUY_COST } });
    plan.pile = movePile(pile, item, -1);
    if (item === "bag") {
      writes.push({ group: "inventory", id: user.id, data: { bag: true, note: "Você achou a Bolsa: agora pode guardar dois itens." } });
      return plan;
    }
    const slot = slotFor(mine, request.amount);
    const old = mine?.[slot];
    writes.push({ group: "inventory", id: user.id, data: { [slot]: item, note: null } });
    // O item substituído volta para a pilha, sem reembolso (livro, 4.4).
    if (old) plan.pile = movePile(plan.pile, old, 1);
    return plan;
  }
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
  const slot = slotOf(held, kind as GameItem);
  if (!slot || held!.usedRound === round) return null;
  const mine: ItemWrite["data"] = { [slot]: null, usedRound: round };
  writes.push({ group: "inventory", id: user.id, data: mine });

  if (kind === "spirit_board") {
    // Só há discussão a partir do 2º dia.
    if (round < 2) return null;
    writes.push({ group: "players", id: target.id, data: { speakingRound: round } });
    plan.announcement = `O Tabuleiro chamou ${target.name}: até a votação, pode responder só com sim, não ou frases curtas.`;
    return plan;
  }
  if (kind === "censer") {
    const role = request.targetId as CharacterRole;
    if (!(role in ROLE_LABELS) || !canDivine(role)) return null;
    mine.note = divination(role, players);
    return plan;
  }
  if (kind === "shield") {
    writes.push({ group: "inventory", id: target.id, data: { shieldRound: round } });
    mine.note = `${target.name} está protegido pelo Escudo nesta noite.`;
    return plan;
  }
  if (kind === "coin_bag") {
    const amount = random() < 0.5 ? 3 : 4;
    writes.push({ group: "players", id: user.id, data: { coins: Math.min(5, user.coins + amount) } });
    mine.note = `O Saco tinha ${amount} moedas (o limite é 5).`;
    return plan;
  }
  if (kind === "scales") {
    const theirs = inventory[target.id];
    const filled = (["item", "item2"] as const).filter((place) => theirs?.[place]);
    if (!filled.length) {
      mine.note = `${target.name} não tinha item. A Balança foi gasta.`;
      return plan;
    }
    const place = filled[Math.floor(random() * filled.length)];
    const old = theirs![place]!;
    const next = drawFrom(withoutBag(pile), random, old);
    // O item do alvo, ainda não usado, volta para a pilha. A Balança é descartada.
    plan.pile = movePile(pile, old, 1);
    if (next) plan.pile = movePile(plan.pile, next, -1);
    writes.push({ group: "inventory", id: target.id, data: { [place]: next, note: "A Balança obrigou você a trocar de item." } });
    mine.note = `${target.name} teve de trocar de item.`;
    return plan;
  }
  const rosary = slotOf(inventory[target.id], "rosary");
  if (kind === "scythe" && rosary) {
    writes.push({ group: "inventory", id: target.id, data: { [rosary]: null, note: "O Terço salvou você." } });
    plan.announcement = `${target.name} foi salvo pelo Terço.`;
    return plan;
  }
  if (kind === "scythe") {
    writes.push({ group: "players", id: target.id, data: { status: "dead", coins: 0, handcuffed: false } });
    writes.push({ group: "inventory", id: target.id, data: { ...NO_ITEMS } });
    plan.death = target;
    plan.announcement = `${target.name} foi morto pela Foice.`;
  } else if (kind === "harp") {
    // Volta sem moedas e sem itens, com as habilidades de novo (livro, 9.2).
    writes.push({ group: "players", id: target.id, data: { status: "alive", coins: 0 } });
    writes.push({ group: "inventory", id: target.id, data: { ...NO_ITEMS, skipUsed: false, reviveUsed: false, kingUsed: false } });
    plan.announcement = `A Harpa tocou: ${target.name} voltou à vida.`;
  } else if (kind === "handcuffs") {
    writes.push({ group: "players", id: target.id, data: { handcuffed: true, handcuffedRound: round } });
    plan.announcement = `${target.name} foi algemado.`;
  } else if (target.handcuffed) {
    writes.push({ group: "players", id: target.id, data: { handcuffed: false } });
    mine[slot] = "handcuffs";
    mine.note = "A Chave abriu a algema, e agora a Algema é sua.";
    plan.announcement = `${target.name} foi libertado da algema.`;
  } else {
    const theirs = inventory[target.id];
    const filled = (["item", "item2"] as const).filter((place) => theirs?.[place]);
    const place = filled[Math.floor(random() * filled.length)];
    const loot = place ? theirs![place]! : null;
    mine[slot] = loot;
    mine.note = loot ? `Você roubou um item de ${target.name}.` : `${target.name} não tinha item. A Chave foi gasta.`;
    if (loot) writes.push({ group: "inventory", id: target.id, data: { [place]: null, note: "Roubaram um item seu." } });
  }
  plan.winner = winnerOf(players.map((player) => ({
    role: player.role,
    status: plan.death?.id === player.id ? "dead" : kind === "harp" && player.id === target.id ? "alive" : player.status,
  })));
  return plan;
}
