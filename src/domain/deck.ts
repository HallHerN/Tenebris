import type { CharacterRole } from "./game";

/** Personagens que já têm arte e podem entrar no sorteio. */
export const PLAYABLE_ROLES = [
  "devil", "worshipper", "angel", "fortune_teller", "soldier",
  "hunter", "king", "joker", "hermit", "necromancer", "peasant",
] as const satisfies readonly CharacterRole[];

/** Cartas do sorteio, mais o Esqueleto, que só surge pelo Necromante. */
export type PlayableRole = (typeof PLAYABLE_ROLES)[number] | "skeleton";

const ART: Partial<Record<PlayableRole, string>> = {
  devil: "diabo", worshipper: "adorador", angel: "anjo", fortune_teller: "cartomante",
  soldier: "soldado", hunter: "cacador", king: "rei", joker: "coringa",
  hermit: "eremita", peasant: "campones",
};

export const cardImage = (role: PlayableRole) => (ART[role] ? `/cartas/${ART[role]}.webp` : undefined);
export const CARD_BACK = "/cartas/verso-escuro.webp";

export type RoleCounts = Partial<Record<(typeof PLAYABLE_ROLES)[number], number>>;

/** Embaralha as cartas (Fisher-Yates) e entrega uma a cada jogador. */
export function dealRoles(playerIds: string[], counts: RoleCounts): Record<string, PlayableRole> {
  const cards = PLAYABLE_ROLES.flatMap((role) => Array<PlayableRole>(counts[role] ?? 0).fill(role));
  if (cards.length !== playerIds.length) throw new Error("A quantidade de cartas deve ser igual à de jogadores.");
  const random = crypto.getRandomValues(new Uint32Array(cards.length));
  for (let i = cards.length - 1; i > 0; i--) {
    const j = random[i] % (i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return Object.fromEntries(playerIds.map((id, index) => [id, cards[index]]));
}
