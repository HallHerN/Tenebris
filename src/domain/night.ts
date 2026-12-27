import type { CharacterRole, PlayerStatus } from "./game";

export type NightActionType = "revive" | "protect" | "shoot" | "kill" | "skip" | "swap" | "pass";
export type Winner = "heroes" | "villains";

export interface NightPlayer { id: string; name: string; role: CharacterRole; status: PlayerStatus; coins: number; handcuffed: boolean; }
/** `role` é o personagem no momento da chamada: uma troca do Coringa não anula o que já foi escolhido. */
export interface TurnData {
  round: number; state: "open" | "sent" | "done"; role?: CharacterRole;
  action: NightActionType | null; targetId: string | null;
}
export type NightTurnData = TurnData & { id: string };
export interface Write { group: "players" | "inventory" | "turns" | "roles"; id: string; data: Record<string, string | number | boolean | null>; }

/** Votação mínima válida (livro, seção 8). */
export const MIN_VOTERS = 3;

export const isVillain = (role?: CharacterRole) => role === "devil" || role === "worshipper";

/** Heróis vencem sem Diabo vivo; vilões vencem quando resta no máximo um herói (livro, 10.2). */
export function winnerOf(players: { role?: CharacterRole; status: PlayerStatus }[]): Winner | null {
  const devils = players.filter((player) => player.role === "devil");
  if (devils.length === 0) return null;
  if (!devils.some((player) => player.status === "alive")) return "heroes";
  return players.filter((player) => player.status === "alive" && !isVillain(player.role)).length <= 1 ? "villains" : null;
}

const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names[0]);

/** Amanhecer: todas as escolhas da noite passam a valer ao mesmo tempo. */
export function planDawn(input: {
  round: number;
  actionId: string;
  players: NightPlayer[];
  turns: NightTurnData[];
  inventory: Record<string, { skipUsed?: boolean; reviveUsed?: boolean } | undefined>;
}): { writes: Write[]; room: Record<string, string | number | object>; winner: Winner | null } {
  const { round, actionId, players, turns, inventory } = input;
  const find = (id?: string | null) => players.find((player) => player.id === id);
  const chosen = turns.filter((turn) => turn.round === round && turn.state !== "open" && turn.action);
  const by = (action: NightActionType, role: CharacterRole) => chosen.filter((turn) => turn.action === action && turn.role === role);
  const alive = (id?: string | null) => find(id)?.status === "alive";

  const writes: Write[] = [];
  const write = (group: Write["group"], id: string, data: Write["data"]) => writes.push({ group, id, data });
  const deaths = new Set<string>();

  const protectedIds = new Set(by("protect", "soldier").map((turn) => turn.targetId));
  for (const turn of by("kill", "devil")) {
    if (alive(turn.targetId) && !protectedIds.has(turn.targetId)) deaths.add(turn.targetId!);
  }
  const shots = by("shoot", "hunter").filter((turn) => alive(turn.targetId) && turn.targetId !== turn.id);
  for (const turn of shots) deaths.add(turn.targetId!);

  // Caçador que errou o Diabo: a vila vota nele automaticamente.
  const coins = new Map(players.map((player) => [player.id, player.coins]));
  const verdicts: string[] = [];
  for (const turn of shots) {
    if (find(turn.targetId)!.role === "devil" || deaths.has(turn.id) || !alive(turn.id)) continue;
    const voters = players.filter((player) => player.status === "alive" && !player.handcuffed
      && player.id !== turn.id && !deaths.has(player.id) && coins.get(player.id)! >= 1);
    const name = find(turn.id)!.name;
    if (voters.length < MIN_VOTERS) {
      verdicts.push(`${name} atirou e errou, mas não houve 3 jogadores com moedas para a votação.`);
      continue;
    }
    for (const voter of voters) coins.set(voter.id, coins.get(voter.id)! - 1);
    deaths.add(turn.id);
    verdicts.push(`${name} atirou e errou: a vila votou (${voters.length} votos) e ele foi executado.`);
  }
  for (const player of players) {
    if (coins.get(player.id) !== player.coins && !deaths.has(player.id)) write("players", player.id, { coins: coins.get(player.id)! });
  }

  for (const id of deaths) {
    write("players", id, { status: "dead", coins: 0, handcuffed: false });
    write("inventory", id, { item: null });
  }

  const revived = new Set<string>();
  for (const turn of by("revive", "angel")) {
    if (find(turn.targetId)?.status !== "dead" || inventory[turn.id]?.reviveUsed) continue;
    write("inventory", turn.id, { reviveUsed: true });
    if (revived.has(turn.targetId!)) continue;
    revived.add(turn.targetId!);
    // Volta sem moedas e sem itens, e recupera as habilidades (livro, 9.2).
    write("players", turn.targetId!, { status: "alive", coins: 0, revivedRound: round });
    write("inventory", turn.targetId!, { skipUsed: false, reviveUsed: false });
  }
  for (const turn of by("skip", "devil")) write("inventory", turn.id, { skipUsed: true });

  const winner = winnerOf(players.map((player) => ({
    role: player.role,
    status: deaths.has(player.id) ? "dead" : revived.has(player.id) ? "alive" : player.status,
  })));
  const names = (ids: Set<string>) => [...ids].map((id) => find(id)!.name);
  const text = [
    deaths.size ? `Amanheceu. ${deaths.size > 1 ? "Morreram" : "Morreu"}: ${list(names(deaths))}.` : "Amanheceu e ninguém morreu.",
    revived.size ? `${list(names(revived))} voltou à vida.` : "",
    ...verdicts,
  ].filter(Boolean).join(" ");

  const day = round + 1;
  const room: Record<string, string | number | object> = {
    phase: winner ? "finished" : "day", round: day, announcement: { round: day, text },
  };
  const victim = find([...deaths][0]);
  if (victim) room.lastAction = { actionId, type: "death", targetId: victim.id, targetName: victim.name, round: day };
  if (winner) room.winner = winner;
  return { writes, room, winner };
}

/**
 * Troca do Coringa, que vale na hora. Ele assume a carta do alvo e o alvo vira
 * Camponês; com o Adorador os dois apenas trocam (livro, 3.8).
 */
export function planSwap(input: { round: number; jokerId: string; players: NightPlayer[]; turns: NightTurnData[] }): {
  writes: Write[];
  team: { id: string; role: CharacterRole; name: string }[];
  /** O Coringa virou Diabo: precisa ser chamado de novo, por último. */
  callAgain: boolean;
} {
  const { round, jokerId, players, turns } = input;
  const turn = turns.find((item) => item.id === jokerId && item.round === round);
  const joker = players.find((player) => player.id === jokerId);
  const target = players.find((player) => player.id === turn?.targetId);
  if (!turn || turn.state !== "sent" || turn.action !== "swap" || joker?.role !== "joker") throw new Error("Não há troca pendente.");
  if (!target || target.id === jokerId || target.status !== "alive") throw new Error("Alvo inválido.");

  const roles: Record<string, CharacterRole> = {
    [joker.id]: target.role,
    [target.id]: target.role === "worshipper" ? "joker" : "peasant",
  };
  const writes: Write[] = Object.entries(roles).map(([id, role]) => ({ group: "roles", id, data: { role } }));
  writes.push({ group: "turns", id: jokerId, data: { state: "done" } });
  const pending = turns.find((item) => item.id === target.id && item.round === round);
  if (target.role === "worshipper") {
    // Quem recebeu o Coringa não troca de volta na mesma noite.
    if (!pending || pending.state === "open") {
      writes.push({ group: "turns", id: target.id, data: { round, state: "done", role: "joker", action: "pass", targetId: null } });
    }
  } else if (pending?.state === "open") {
    writes.push({ group: "turns", id: target.id, data: { role: "peasant" } });
  }
  const team = players.map((player) => ({ id: player.id, name: player.name, role: roles[player.id] ?? player.role }))
    .filter((player) => isVillain(player.role));
  return { writes, team, callAgain: target.role === "devil" };
}
