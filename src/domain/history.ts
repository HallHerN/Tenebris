/** Frases do histórico da partida. Só o Mestre guia vê durante o jogo; no fim, todos. */
import { ITEM_LABELS, ROLE_LABELS, type CharacterRole, type GameItem } from "./game";
import type { NightPlayer, TurnData } from "./night";
import type { UsePlan, UseRequest } from "./items";

type Named = { id: string; name: string };
const nameOf = (players: Named[], id?: string | null) => players.find((player) => player.id === id)?.name ?? "alguém";

const VERBS = {
  revive: "tentou reviver", protect: "protegeu", shoot: "atirou em", kill: "atacou", raise: "tentou erguer", block: "bloqueou",
} as const;

export function nightLines(round: number, turns: (TurnData & { id: string })[], players: Named[]): string[] {
  const made = turns.filter((turn) => turn.round === round && turn.state !== "open" && turn.action && turn.role);
  const blocked = new Set(made.filter((turn) => turn.action === "block").map((turn) => turn.targetId));
  return made.flatMap((turn) => {
    const { action, targetId } = turn;
    // A troca do Coringa é registrada na hora em que acontece.
    if (action === "pass" || action === "swap" || !action) return [];
    const who = `${nameOf(players, turn.id)} (${ROLE_LABELS[turn.role!]})`;
    const what = action === "skip" ? "escolheu não matar"
      : action === "divine" ? `investigou ${ROLE_LABELS[targetId as CharacterRole] ?? "um personagem"}`
      : action === "pick" ? `quis ficar com ${ITEM_LABELS[targetId as GameItem] ?? "um item"}`
      : `${VERBS[action]} ${nameOf(players, targetId)}`;
    return [`${who} ${what}${action !== "block" && blocked.has(turn.id) ? ", mas foi bloqueado" : ""}.`];
  });
}

export function swapLines(jokerId: string, targetId: string | null | undefined, players: Named[], blocked: boolean): string[] {
  return [`${nameOf(players, jokerId)} (Coringa) ${blocked ? "tentou trocar de carta com" : "trocou de carta com"} ${nameOf(players, targetId)}${blocked ? ", mas foi bloqueado" : ""}.`];
}

export function useLines(request: UseRequest, players: NightPlayer[], plan: UsePlan): string[] {
  const who = nameOf(players, request.id);
  const target = nameOf(players, request.targetId);
  const result = plan.announcement ? [plan.announcement] : [];
  if (request.item === "buy") {
    const got = plan.writes.find((write) => write.group === "inventory")?.data;
    const item = (got?.bag ? "bag" : got?.item ?? got?.item2) as GameItem | undefined;
    return item ? [`${who} comprou: ${ITEM_LABELS[item]}.`] : [];
  }
  if (request.item === "transfer") return [`${who} deu ${request.amount} moeda(s) a ${target}.`];
  if (request.item === "release") return [`${who} pagou para libertar ${target}.`];
  if (request.item === "king") return result;
  if (request.item === "censer") return [`${who} usou o Incensário para descobrir ${ROLE_LABELS[request.targetId as CharacterRole]}.`];
  const label = ITEM_LABELS[request.item as GameItem];
  return [`${who} usou ${label}${request.targetId !== request.id ? ` em ${target}` : ""}.`, ...result];
}

export function voteLines(votes: { voterId: string; targetId: string }[], players: Named[], outcome: string): string[] {
  const cast = votes.map((vote) => `${nameOf(players, vote.voterId)} em ${nameOf(players, vote.targetId)}`);
  return [...(cast.length ? [`Votos: ${cast.join("; ")}.`] : []), outcome];
}
