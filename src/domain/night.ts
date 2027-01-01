import { movePile, NO_ITEMS, slotFor, slotOf, type Pile, type Slots } from "./itemCards";
import { ITEM_LABELS, ROLE_LABELS, type CharacterRole, type GameItem, type PlayerStatus } from "./game";

export type NightActionType = "revive" | "protect" | "shoot" | "kill" | "skip" | "swap" | "divine" | "pick" | "raise" | "block" | "pass";
export type Winner = "heroes" | "villains";

export interface NightPlayer { id: string; name: string; role: CharacterRole; status: PlayerStatus; coins: number; handcuffed: boolean; handcuffedRound?: number; skeleton?: boolean; }

/** Algemado não age à noite. O Diabo perde só a noite em que foi algemado (livro, 6.3). */
export const sitsOutNight = (player: { handcuffed?: boolean; handcuffedRound?: number }, role: string | undefined, round: number): boolean =>
  player.handcuffed === true && !(role === "devil" && (player.handcuffedRound ?? -1) < round);
/** `role` é o personagem no momento da chamada: uma troca do Coringa não anula o que já foi escolhido. */
export interface TurnData {
  round: number; state: "open" | "sent" | "done"; role?: CharacterRole;
  action: NightActionType | null; targetId: string | null;
  /** Eremita: as duas cartas oferecidas nesta noite. */
  options?: GameItem[];
}
export type NightTurnData = TurnData & { id: string };
export interface Write { group: "players" | "inventory" | "turns" | "roles"; id: string; data: Record<string, string | number | boolean | null>; }

/** Acordam junto com o Diabo e têm a própria vez depois da vila. */
export const actsLast = (role?: string) => role === "devil" || role === "worshipper" || role === "necromancer";

/** Votação mínima válida (livro, seção 8). */
export const MIN_VOTERS = 3;

/** O Incensário e a Cartomante não descobrem os vilões. */
export const canDivine = (role: string) => !["devil", "worshipper", "necromancer", "skeleton"].includes(role);

export function divination(role: CharacterRole, players: { role?: CharacterRole; name: string; status: PlayerStatus }[]): string {
  const holders = players.filter((player) => player.role === role).map((player) => player.name + (player.status === "dead" ? " (morto)" : ""));
  return holders.length ? `${ROLE_LABELS[role]}: ${holders.join(", ")}.` : `Ninguém na partida é ${ROLE_LABELS[role]}.`;
}

export const isVillain = (role?: CharacterRole) => role === "devil" || role === "worshipper" || role === "necromancer" || role === "skeleton";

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
  inventory: Record<string, (Slots & { skipUsed?: boolean; reviveUsed?: boolean; raiseUsed?: boolean; blockUsed?: boolean; shieldRound?: number }) | undefined>;
  pile?: Pile;
}): { writes: Write[]; room: Record<string, string | number | object>; winner: Winner | null; pile?: Pile; team?: { id: string; name: string; role: CharacterRole }[] } {
  const { round, actionId, players, turns, inventory } = input;
  let pile = input.pile;
  const find = (id?: string | null) => players.find((player) => player.id === id);
  const made = turns.filter((turn) => turn.round === round && turn.state !== "open" && turn.action);
  // O bloqueio do Esqueleto anula a ação sem gastar a habilidade de quem foi bloqueado.
  const blocks = made.filter((turn) => turn.action === "block" && turn.role === "skeleton" && !inventory[turn.id]?.blockUsed);
  const blocked = new Set(blocks.map((turn) => turn.targetId));
  const chosen = made.filter((turn) => turn.action !== "block" && !blocked.has(turn.id));
  const by = (action: NightActionType, role: CharacterRole) => chosen.filter((turn) => turn.action === action && turn.role === role);
  const alive = (id?: string | null) => find(id)?.status === "alive";

  const writes: Write[] = [];
  const write = (group: Write["group"], id: string, data: Write["data"]) => writes.push({ group, id, data });
  const deaths = new Set<string>();

  const protectedIds = new Set(by("protect", "soldier").map((turn) => turn.targetId));
  // O Escudo usado de dia vale contra qualquer ataque desta noite.
  const shielded = (id: string) => inventory[id]?.shieldRound === round;
  for (const turn of by("kill", "devil")) {
    if (alive(turn.targetId) && !protectedIds.has(turn.targetId) && !shielded(turn.targetId!)) deaths.add(turn.targetId!);
  }
  const shots = by("shoot", "hunter").filter((turn) => alive(turn.targetId) && turn.targetId !== turn.id);
  for (const turn of shots) if (!shielded(turn.targetId!)) deaths.add(turn.targetId!);
  // O Terço salva de um ataque, uma vez (não salva do julgamento).
  for (const id of [...deaths]) {
    const rosary = slotOf(inventory[id], "rosary");
    if (!rosary) continue;
    deaths.delete(id);
    write("inventory", id, { [rosary]: null, note: "O Terço salvou você esta noite." });
  }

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
    const cross = slotOf(inventory[turn.id], "cross");
    if (cross) {
      write("inventory", turn.id, { [cross]: null, note: "A Cruz livrou você do julgamento." });
      verdicts.push(`${name} atirou e errou, mas a Cruz o livrou do julgamento.`);
      continue;
    }
    deaths.add(turn.id);
    verdicts.push(`${name} atirou e errou: a vila votou (${voters.length} votos) e ele foi executado.`);
  }
  for (const player of players) {
    if (coins.get(player.id) !== player.coins && !deaths.has(player.id)) write("players", player.id, { coins: coins.get(player.id)! });
  }

  for (const id of deaths) {
    write("players", id, { status: "dead", coins: 0, handcuffed: false });
    write("inventory", id, { ...NO_ITEMS });
  }

  const revived = new Set<string>();
  for (const turn of by("revive", "angel")) {
    if (find(turn.targetId)?.status !== "dead" || find(turn.targetId)?.skeleton || inventory[turn.id]?.reviveUsed) continue;
    write("inventory", turn.id, { reviveUsed: true });
    if (revived.has(turn.targetId!)) continue;
    revived.add(turn.targetId!);
    // Volta sem moedas e sem itens, e recupera as habilidades (livro, 9.2).
    write("players", turn.targetId!, { status: "alive", coins: 0, revivedRound: round });
    write("inventory", turn.targetId!, { skipUsed: false, reviveUsed: false, raiseUsed: false, kingUsed: false });
  }
  // Necromante: um morto se levanta como Esqueleto, uma vez por partida.
  const raised = new Set<string>();
  for (const turn of by("raise", "necromancer")) {
    const target = find(turn.targetId);
    if (target?.status !== "dead" || target.skeleton || revived.has(target.id) || inventory[turn.id]?.raiseUsed) continue;
    write("inventory", turn.id, { raiseUsed: true });
    if (raised.has(target.id)) continue;
    raised.add(target.id);
    write("players", target.id, { status: "alive", coins: 0, skeleton: true, revivedRound: round });
    write("roles", target.id, { role: "skeleton" });
    write("inventory", target.id, { ...NO_ITEMS });
  }
  for (const turn of blocks) write("inventory", turn.id, { blockUsed: true });
  for (const turn of by("divine", "fortune_teller")) {
    const role = turn.targetId as CharacterRole;
    if (!deaths.has(turn.id) && role in ROLE_LABELS && canDivine(role)) write("inventory", turn.id, { note: divination(role, players) });
  }
  for (const turn of by("pick", "hermit")) {
    const item = turn.targetId as GameItem;
    if (deaths.has(turn.id) || !turn.options?.includes(item)) continue;
    const slot = slotFor(inventory[turn.id]);
    if (pile) {
      // Outro jogador pode ter levado a última cópia.
      if (!(pile[item]! > 0)) continue;
      const old = inventory[turn.id]?.[slot];
      pile = movePile(pile, item, -1);
      if (old) pile = movePile(pile, old, 1);
    }
    write("inventory", turn.id, { [slot]: item, note: `Você ficou com: ${ITEM_LABELS[item]}.` });
  }
  for (const turn of by("skip", "devil")) write("inventory", turn.id, { skipUsed: true });

  const after = players.map((player) => ({
    id: player.id, name: player.name,
    role: raised.has(player.id) ? "skeleton" as const : player.role,
    status: deaths.has(player.id) ? "dead" as const : revived.has(player.id) || raised.has(player.id) ? "alive" as const : player.status,
  }));
  const winner = winnerOf(after);
  const names = (ids: Set<string>) => [...ids].map((id) => find(id)!.name);
  const text = [
    deaths.size ? `Amanheceu. ${deaths.size > 1 ? "Morreram" : "Morreu"}: ${list(names(deaths))}.` : "Amanheceu e ninguém morreu.",
    revived.size ? `${list(names(revived))} voltou à vida.` : "",
    raised.size ? `${list(names(raised))} se levantou como Esqueleto.` : "",
    ...verdicts,
  ].filter(Boolean).join(" ");

  const day = round + 1;
  const room: Record<string, string | number | object> = {
    phase: winner ? "finished" : "day", round: day, announcement: { round: day, text },
  };
  const victim = find([...deaths][0]);
  if (victim) room.lastAction = { actionId, type: "death", targetId: victim.id, targetName: victim.name, round: day };
  if (winner) room.winner = winner;
  const team = raised.size ? after.filter((player) => isVillain(player.role)).map(({ id, name, role }) => ({ id, name, role })) : undefined;
  return { writes, room, winner, pile, team };
}

/**
 * Troca do Coringa, que vale na hora. Ele assume a carta do alvo (inclusive a do
 * Diabo) e o alvo vira Camponês. Com o Adorador não há troca: o Adorador continua
 * Adorador e o Coringa vira Camponês.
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
  if (!target || target.id === jokerId || target.status !== "alive" || target.skeleton) throw new Error("Alvo inválido.");

  // Bloqueado pelo Esqueleto: a troca não acontece.
  if (turns.some((item) => item.round === round && item.state !== "open" && item.action === "block" && item.role === "skeleton" && item.targetId === jokerId)) {
    return {
      writes: [{ group: "turns", id: jokerId, data: { state: "done" } }], callAgain: false,
      team: players.filter((player) => isVillain(player.role)).map(({ id, name, role }) => ({ id, name, role })),
    };
  }
  // O Necromante é um tipo de Adorador: vale a mesma exceção.
  const worshipper = target.role === "worshipper" || target.role === "necromancer";
  const roles: Record<string, CharacterRole> = worshipper
    ? { [joker.id]: "peasant" }
    : { [joker.id]: target.role, [target.id]: "peasant" };
  const writes: Write[] = Object.entries(roles).map(([id, role]) => ({ group: "roles", id, data: { role } }));
  writes.push({ group: "turns", id: jokerId, data: { state: "done" } });
  // Quem perdeu a carta e ainda não respondeu passa a jogar como Camponês.
  const pending = turns.find((item) => item.id === target.id && item.round === round);
  if (!worshipper && pending?.state === "open") writes.push({ group: "turns", id: target.id, data: { role: "peasant" } });
  const team = players.map((player) => ({ id: player.id, name: player.name, role: roles[player.id] ?? player.role }))
    .filter((player) => isVillain(player.role));
  return { writes, team, callAgain: target.role === "devil" };
}
