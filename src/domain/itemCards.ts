import type { GameItem } from "./game";

/** Itens com arte própria: são os que podem sair na compra. */
const ART: Partial<Record<GameItem, string>> = {
  harp: "harpa", scythe: "foice", handcuffs: "algema", key: "chave",
  censer: "incensario", spirit_board: "tabuleiro",
  shield: "escudo", rosary: "terco", coin_bag: "saco-de-moedas", scales: "balanca", cross: "cruz", bag: "bolsa",
};

export const itemImage = (item: GameItem) => (ART[item] ? `/cartas/${ART[item]}.webp` : undefined);
export const ITEM_BACK = "/cartas/verso-claro.webp";

/** Quantas cópias de cada item ainda estão na pilha. */
export type Pile = Partial<Record<GameItem, number>>;

/** Partidas sem pilha gravada: os itens habilitados, sem limite prático. */
export const pileFrom = (enabled: GameItem[] = []): Pile =>
  Object.fromEntries(enabled.filter((item) => ART[item]).map((item) => [item, 99]));

/** O que cada um carrega. A Bolsa abre o segundo espaço e não ocupa nenhum. */
export interface Slots { item?: GameItem | null; item2?: GameItem | null; bag?: boolean; }
export type Slot = "item" | "item2";
export const NO_ITEMS = { item: null, item2: null, bag: false };

export const slotOf = (held: Slots | undefined, item: GameItem): Slot | null =>
  held?.item === item ? "item" : held?.item2 === item ? "item2" : null;

/** Onde entra uma carta nova: num espaço livre ou, se não houver, no escolhido. */
export const slotFor = (held: Slots | undefined, replace = 1): Slot =>
  !held?.item ? "item" : !held.bag ? "item" : !held.item2 ? "item2" : replace === 2 ? "item2" : "item";

/** A Bolsa não pode ir para um espaço por troca, roubo ou Eremita. */
export const withoutBag = (pile: Pile): Pile => ({ ...pile, bag: 0 });

/** Sorteia uma carta da pilha (mais cópias, mais chance) sem retirá-la. */
export function drawFrom(pile: Pile, random: () => number = Math.random, except?: GameItem | null): GameItem | null {
  const cards = (Object.keys(pile) as GameItem[]).filter((item) => ART[item] && item !== except && pile[item]! > 0);
  let at = random() * cards.reduce((sum, item) => sum + pile[item]!, 0);
  for (const item of cards) {
    at -= pile[item]!;
    if (at < 0) return item;
  }
  return null;
}

/** Tira (ou devolve) cartas da pilha, sem alterar o original. */
export const movePile = (pile: Pile, item: GameItem, delta: number): Pile =>
  ({ ...pile, [item]: Math.max(0, (pile[item] ?? 0) + delta) });

/** As duas cartas que o Eremita compra à noite para escolher uma. */
export function drawPair(pile: Pile, random: () => number = Math.random): GameItem[] {
  const pair: GameItem[] = [];
  let left = withoutBag(pile);
  while (pair.length < 2) {
    const item = drawFrom(left, random);
    if (!item) break;
    pair.push(item);
    left = movePile(left, item, -1);
  }
  return pair;
}
