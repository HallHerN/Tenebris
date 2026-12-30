import type { RoleCounts } from "../domain/deck";
import type { GameItem, GameMode } from "../domain/game";
import type { Pile } from "../domain/itemCards";

/** A última configuração usada pelo admin, para jogar de novo ou só ajustar. */
export interface LastSetup { counts: RoleCounts; mode: GameMode; enabledItems: GameItem[]; minutes: number; itemCounts?: Pile; }

const key = (code: string) => `tenebris:config:${code}`;

export function readSetup(code: string): LastSetup | null {
  try { return JSON.parse(localStorage.getItem(key(code)) ?? "null") as LastSetup | null; } catch { return null; }
}

export function saveSetup(code: string, setup: LastSetup) {
  try { localStorage.setItem(key(code), JSON.stringify(setup)); } catch { /* armazenamento indisponível */ }
}
