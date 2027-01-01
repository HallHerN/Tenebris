/**
 * Regras e entidades centrais do Tenebris.
 * Este arquivo não contém estado de interface nem acesso a serviços externos.
 */

export const CHARACTER_ROLES = [
  "devil", "worshipper", "angel", "fortune_teller", "soldier", "hunter",
  "king", "joker", "hermit", "necromancer", "skeleton", "mimic", "peasant",
] as const;

export type CharacterRole = (typeof CHARACTER_ROLES)[number];
export const GAME_ITEMS = ["harp", "scythe", "handcuffs", "key", "censer", "spirit_board", "shield", "rosary", "coin_bag", "scales", "cross", "bag", "handcuff_release"] as const;
export type GameItem = (typeof GAME_ITEMS)[number];
export type PlayerStatus = "alive" | "dead";
export type GameMode = "guided" | "ai";
export type AutomaticStage = "night_actions" | "day_dice" | "shopping" | "discussion" | "voting" | "finished";
export type GuidedStage = "day_dice" | "shopping_discussion" | null;

export interface RoleSelection { role: CharacterRole; quantity: number; }
export interface GameSetup {
  playerCount: number;
  roles: RoleSelection[];
  enabledItems: GameItem[];
  jokerInfinite: boolean;
  mode: GameMode;
}
export interface Player {
  id: string;
  displayName: string;
  status: PlayerStatus;
  /** Papel secreto: nunca deve ser enviado aos demais jogadores. */
  secretRole?: CharacterRole;
  coins: number;
  carriedItem: GameItem | null;
  isHandcuffed: boolean;
}
export type GamePhase = "lobby" | "day" | "judgment" | "night" | "finished";
export interface GameRoom {
  id: string;
  joinCode: string;
  masterId: string;
  mode: GameMode;
  phase: GamePhase;
  automaticStage?: AutomaticStage;
  guidedStage?: GuidedStage;
  round: number;
  setup: GameSetup;
  players: Player[];
}

export const ROLE_LABELS: Record<CharacterRole, string> = {
  devil: "Diabo", worshipper: "Adorador", angel: "Anjo", fortune_teller: "Cartomante",
  soldier: "Soldado", hunter: "Caçador", king: "Rei", joker: "Coringa",
  hermit: "Eremita", necromancer: "Necromante", skeleton: "Esqueleto",
  mimic: "Metamorfo / Mímico", peasant: "Camponês",
};
export const ITEM_LABELS: Record<GameItem, string> = {
  harp: "Harpa", scythe: "Foice", handcuffs: "Algema", key: "Chave",
  censer: "Incensário", spirit_board: "Tabuleiro",
  shield: "Escudo", rosary: "Terço", coin_bag: "Saco de Moedas", scales: "Balança", cross: "Cruz", bag: "Bolsa", handcuff_release: "Libertação da Algema",
};
