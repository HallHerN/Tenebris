import type { GameItem } from "./game";

/** Itens com arte própria: são os que podem sair na compra. */
const ART: Partial<Record<GameItem, string>> = {
  harp: "harpa", scythe: "foice", handcuffs: "algema", key: "chave",
  censer: "incensario", spirit_board: "tabuleiro",
  shield: "escudo", rosary: "terco", coin_bag: "saco-de-moedas", scales: "balanca", cross: "cruz",
};

export const itemImage = (item: GameItem) => (ART[item] ? `/cartas/${ART[item]}.webp` : undefined);
export const ITEM_BACK = "/cartas/verso-claro.webp";

/** Sorteia um dos itens habilitados na partida. */
export function drawItem(enabled: GameItem[]): GameItem | undefined {
  const pile = enabled.filter((item) => ART[item]);
  if (!pile.length) return undefined;
  return pile[crypto.getRandomValues(new Uint32Array(1))[0] % pile.length];
}

/** As duas cartas que o Eremita compra à noite para escolher uma. */
export function drawPair(enabled: GameItem[], random: () => number = Math.random): GameItem[] {
  const pile = enabled.filter((item) => ART[item]);
  const pair: GameItem[] = [];
  while (pair.length < 2 && pile.length) pair.push(...pile.splice(Math.floor(random() * pile.length), 1));
  return pair;
}
