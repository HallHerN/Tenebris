/** Mestre automático. Cada chamada de `step` avança no máximo um passo da partida. */
import { randomUUID } from "node:crypto";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { dealRoles, PLAYABLE_ROLES, type PlayableRole, type RoleCounts } from "../src/domain/deck";
import { resolveVote, type RuntimePlayer } from "../src/domain/gameplay";
import { actsLast, isVillain, planDawn, planSwap, winnerOf, type NightPlayer, type TurnData, sitsOutNight } from "../src/domain/night";
import { crossSaved, DISCUSSION_SKIPPED, voteMessage } from "../src/domain/voting";
import { drawPair, NO_ITEMS, pileFrom, slotOf, type Pile } from "../src/domain/itemCards";
import { nightLines, swapLines, useLines, voteLines } from "../src/domain/history";
import { planUse, USABLE_ITEMS, type UseRequest } from "../src/domain/items";

export const TURN_MS = 120_000;
/** Quem não tem o que fazer à noite só confirma; a vila não espera dois minutos por isso. */
export const IDLE_TURN_MS = 30_000;
export const DICE_MS = 120_000;
export const VOTE_MS = 120_000;
export const SHOP_MS = 120_000;

/** `again`: há outro passo imediato. `wakeAt`: próximo prazo a vencer. */
export interface StepResult { again?: boolean; wakeAt?: number; }

type Data = Record<string, any>;
interface State {
  room: Data;
  players: (Data & { id: string })[];
  roles: Record<string, PlayableRole>;
  turns: (TurnData & { id: string; deadline?: number })[];
  votes: { voterId: string; targetId: string }[];
  inventory: Record<string, Data>;
  /** Quem pediu para pular a etapa atual. */
  skips: Set<string>;
  uses: UseRequest[];
  pile: Pile;
}

const pick = <T>(list: T[], random: () => number) => list[Math.floor(random() * list.length)];

export async function step(db: Firestore, code: string, now = Date.now(), random: () => number = Math.random): Promise<StepResult> {
  const roomRef = db.collection("rooms").doc(code);
  return db.runTransaction(async (tx) => {
    const snapshot = await tx.get(roomRef);
    const room = snapshot.data();
    if (!room || room.mode !== "ai" || room.phase === "finished") return {};
    const list = async (name: string) => (await tx.get(roomRef.collection(name))).docs;
    const [players, roles, turns, votes, inventory, skips, uses] = await Promise.all(["players", "roles", "turns", "votes", "inventory", "skips", "uses"].map(list));
    const stock = (await tx.get(roomRef.collection("pile").doc("stock"))).data()?.counts as Pile | undefined;
    const skipStage = room.automaticStage === "voting" ? "voting" : "discussion";
    const state: State = {
      room,
      pile: stock ?? pileFrom(room.enabledItems),
      players: players.map((item) => ({ id: item.id, ...item.data() })),
      roles: Object.fromEntries(roles.map((item) => [item.id, item.data().role])),
      turns: turns.map((item) => ({ id: item.id, ...(item.data() as TurnData) })),
      votes: votes.map((item) => ({ voterId: item.id, targetId: item.data().targetId })),
      inventory: Object.fromEntries(inventory.map((item) => [item.id, item.data()])),
      skips: new Set(skips.filter((item) => item.data().round === room.round && item.data().stage === skipStage).map((item) => item.id)),
      uses: uses.map((item) => ({ id: item.id, ...(item.data() as Omit<UseRequest, "id">) })),
    };
    // Partida nova: o histórico anterior sai.
    const oldLog = room.phase === "lobby" && room.startRequest ? await list("log") : [];
    const sub = (group: string, id: string) => roomRef.collection(group).doc(id);
    for (const entry of oldLog) tx.delete(entry.ref);
    const update = (data: Data) => tx.update(roomRef, data);

    if (state.uses.length) return use(tx, state, sub, update, now, random);
    if (room.phase === "lobby") return start(tx, state, sub, update, now);
    if (room.automaticStage === "night_actions") return night(tx, state, sub, update, now, random);
    if (room.automaticStage === "day_dice") return dice(state, update, now);
    if (room.automaticStage === "shopping") return discussion(tx, state, sub, update, now);
    if (room.automaticStage === "voting") return voting(tx, state, sub, update, now);
    return {};
  });
}

type Sub = (group: string, id: string) => FirebaseFirestore.DocumentReference;
type Update = (data: Data) => void;

function record(tx: Transaction, sub: Sub, round: number, lines: string[]) {
  // Id crescente não é necessário: a ordem vem de `at`.
  if (lines.length) tx.set(sub("log", randomUUID()), { round, at: FieldValue.serverTimestamp(), lines });
}

/** Um pedido de item por passo; fora do dia ou inválido, é só descartado. */
function use(tx: Transaction, { room, players, roles, inventory, uses, pile }: State, sub: Sub, update: Update, now: number, random: () => number): StepResult {
  const request = uses[0];
  tx.delete(sub("uses", request.id));
  const table: NightPlayer[] = players.map((player) => ({
      id: player.id, name: player.name, role: roles[player.id], status: player.status,
      coins: player.coins ?? 0, handcuffed: player.handcuffed === true, handcuffedRound: player.handcuffedRound, skeleton: player.skeleton === true,
    }));
  const plan = room.automaticStage !== "shopping" ? null : planUse({
    round: room.round, request, inventory, random, pile,
    players: table,
  });
  if (!plan) return { again: true };
  record(tx, sub, room.round, useLines(request, table, plan));
  if (plan.pile) tx.set(sub("pile", "stock"), { counts: plan.pile });
  for (const change of plan.writes) tx.set(sub(change.group, change.id), change.data, { merge: true });
  if (plan.announcement) update({
    announcement: { round: room.round, text: plan.announcement },
    ...(plan.death ? { lastAction: { actionId: `item-${room.round}-${request.id}`, type: "death", targetId: plan.death.id, targetName: plan.death.name, round: room.round } } : {}),
    ...(plan.winner ? { phase: "finished", automaticStage: "finished", winner: plan.winner } : {}),
    ...(plan.judgment ? { phase: "judgment", automaticStage: "voting", votingClosed: false, stageEndsAt: now + VOTE_MS } : {}),
  });
  return { again: !plan.winner };
}

function start(tx: Transaction, { room, players, turns, votes, pile }: State, sub: Sub, update: Update, now: number): StepResult {
  const counts: RoleCounts | undefined = room.startRequest?.counts;
  if (!counts) return {};
  const valid = Object.entries(counts).every(([role, total]) => (PLAYABLE_ROLES as readonly string[]).includes(role)
    && Number.isInteger(total) && total! >= 0 && total! <= players.length);
  const total = Object.values(counts).reduce((sum, value) => sum + (value ?? 0), 0);
  if (!valid || total !== players.length || !counts.devil) {
    update({ startRequest: FieldValue.delete(), announcement: { round: 0, text: "Não foi possível iniciar: confira as cartas e inclua um Diabo." } });
    return {};
  }
  const roles = dealRoles(players.map((player) => player.id), counts);
  tx.set(sub("pile", "stock"), { counts: room.itemCounts ?? pile });
  for (const turn of turns) tx.delete(sub("turns", turn.id));
  for (const vote of votes) tx.delete(sub("votes", vote.voterId));
  for (const player of players) {
    tx.set(sub("roles", player.id), { role: roles[player.id] });
    tx.set(sub("inventory", player.id), { item: null });
  }
  tx.set(sub("team", "evil"), {
    members: players.filter((player) => isVillain(roles[player.id]))
      .map((player) => ({ id: player.id, role: roles[player.id], name: player.name })),
  });
  update({
    startRequest: FieldValue.delete(), announcement: FieldValue.delete(),
    phase: "day", round: 1, automaticStage: "day_dice", guidedStage: null, votingClosed: false, stageEndsAt: now + DICE_MS,
  });
  return { again: true };
}

/** Um jogador por vez, em ordem sorteada; Diabo por último, junto do Adorador. */
function night(tx: Transaction, state: State, sub: Sub, update: Update, now: number, random: () => number): StepResult {
  const { room, players, roles, turns, inventory, pile } = state;
  const current = turns.filter((turn) => turn.round === room.round);
  const trace = (text: string) => console.log(`${new Date().toISOString()} rodada ${room.round}: ${text}`);
  const pass = (id: string) => tx.set(sub("turns", id), { round: room.round, state: "done", role: roles[id], action: "pass", targetId: null });
  const table = (): NightPlayer[] => players.map((player) => ({
    id: player.id, name: player.name, role: roles[player.id], status: player.status,
    coins: player.coins ?? 0, handcuffed: player.handcuffed === true, handcuffedRound: player.handcuffedRound, skeleton: player.skeleton === true,
  }));

  const sent = current.find((turn) => turn.state === "sent");
  if (sent) {
    if (sent.action !== "swap") {
      // Só guarda a escolha: ela vale ao amanhecer.
      tx.update(sub("turns", sent.id), { state: "done" });
      return { again: true };
    }
    try {
      const plan = planSwap({ round: room.round, jokerId: sent.id, players: table(), turns });
      for (const change of plan.writes) {
        if (plan.callAgain && change.group === "turns" && change.id === sent.id) tx.delete(sub("turns", sent.id));
        else tx.set(sub(change.group, change.id), change.data, { merge: true });
      }
      tx.set(sub("team", "evil"), { members: plan.team });
      const blocked = turns.some((turn) => turn.round === room.round && turn.action === "block" && turn.targetId === sent.id);
      record(tx, sub, room.round, swapLines(sent.id, sent.targetId, table(), blocked));
    } catch {
      pass(sent.id); // troca inválida vale como passar a vez
    }
    return { again: true };
  }

  const open = current.find((turn) => turn.state === "open");
  if (open) {
    const deadline = open.deadline ?? 0;
    if (now < deadline) return { wakeAt: deadline };
    trace(`tempo esgotado na vez de ${open.role}`);
    pass(open.id);
    return { again: true };
  }

  const waiting = players.filter((player) => player.status === "alive" && !sitsOutNight(player as { handcuffed?: boolean; handcuffedRound?: number }, roles[player.id], room.round)
    && !current.some((turn) => turn.id === player.id));
  // O Esqueleto vai primeiro, para o bloqueio valer até contra a troca do Coringa.
  const skeletons = waiting.filter((player) => roles[player.id] === "skeleton");
  const others = waiting.filter((player) => !actsLast(roles[player.id]));
  const necromancers = waiting.filter((player) => roles[player.id] === "necromancer");
  const devils = waiting.filter((player) => roles[player.id] === "devil");
  const next = skeletons[0] ?? (others.length ? pick(others, random) : devils.length ? pick(devils, random) : necromancers[0]);
  if (next) {
    const limit = roles[next.id] === "peasant" || roles[next.id] === "king" ? IDLE_TURN_MS : TURN_MS;
    trace(`vez de ${roles[next.id]} aberta, faltam ${waiting.length - 1}`);
    tx.set(sub("turns", next.id), { round: room.round, state: "open", role: roles[next.id], action: null, targetId: null, deadline: now + limit, ...(roles[next.id] === "hermit" ? { options: drawPair(pile, random) } : {}) });
    if (roles[next.id] === "devil") {
      // O Necromante acorda junto, com a própria escolha.
      for (const ally of necromancers) tx.set(sub("turns", ally.id), { round: room.round, state: "open", role: "necromancer", action: null, targetId: null, deadline: now + TURN_MS });
      for (const ally of waiting.filter((player) => roles[player.id] === "worshipper")) pass(ally.id);
    }
    return { wakeAt: now + limit };
  }

  const plan = planDawn({ round: room.round, actionId: `night-${room.round}`, players: table(), turns, inventory, pile });
  record(tx, sub, room.round, [...nightLines(room.round, turns, table()), (plan.room.announcement as { text: string }).text]);
  if (plan.team) tx.set(sub("team", "evil"), { members: plan.team });
  if (plan.pile && plan.pile !== pile) tx.set(sub("pile", "stock"), { counts: plan.pile });
  for (const change of plan.writes) tx.set(sub(change.group, change.id), change.data, { merge: true });
  update({
    ...plan.room,
    ...(plan.winner ? { automaticStage: "finished" } : { automaticStage: "day_dice", stageEndsAt: now + DICE_MS }),
  });
  return plan.winner ? {} : { wakeAt: now + DICE_MS };
}

function dice({ room, players }: State, update: Update, now: number): StepResult {
  const waiting = players.some((player) => player.status === "alive" && !player.handcuffed && player.diceRound !== room.round);
  if (waiting && now < room.stageEndsAt) return { wakeAt: room.stageEndsAt };
  // Na 1ª rodada só há compras; a discussão começa no 2º dia.
  const first = room.round === 1;
  const endsAt = now + (first ? SHOP_MS : (room.discussionMinutes ?? 5) * 60_000);
  update({ automaticStage: "shopping", stageEndsAt: endsAt, ...(first ? {} : { discussionStartedAt: now }) });
  return { wakeAt: endsAt };
}

function discussion(tx: Transaction, { room, players, inventory, votes, skips }: State, sub: Sub, update: Update, now: number): StepResult {
  const able = players.filter((player) => player.status === "alive" && !player.handcuffed);
  const allSkipped = able.length > 0 && able.every((player) => skips.has(player.id));
  if (room.round === 1) {
    const canBuy = room.enabledItems?.length && players.some((player) => player.status === "alive" && !player.handcuffed
      && (player.coins ?? 0) >= 3);
    // Quem tem item usável ainda pode querer usá-lo antes da noite.
    const canUse = able.some((player) => [inventory[player.id]?.item, inventory[player.id]?.item2].some((item) => USABLE_ITEMS.includes(item) && item !== "harp" && item !== "spirit_board"));
    if ((canBuy || canUse) && !allSkipped && now < room.stageEndsAt) return { wakeAt: room.stageEndsAt };
    update({ phase: "night", automaticStage: "night_actions" });
    return { again: true };
  }
  if (!allSkipped && now < room.stageEndsAt) return { wakeAt: room.stageEndsAt };
  for (const vote of votes) tx.delete(sub("votes", vote.voterId));
  update({
    phase: "judgment", automaticStage: "voting", votingClosed: false, stageEndsAt: now + VOTE_MS,
    ...(allSkipped ? { announcement: { round: room.round, text: DISCUSSION_SKIPPED } } : {}),
  });
  return { again: true };
}

function voting(tx: Transaction, { room, players, roles, votes, skips, inventory }: State, sub: Sub, update: Update, now: number): StepResult {
  const able = players.filter((player) => player.status === "alive" && !player.handcuffed);
  const pending = able.filter((player) => (player.coins ?? 0) >= 1 && !skips.has(player.id) && !votes.some((vote) => vote.voterId === player.id));
  // Encerra quando todos votaram, o tempo acabou, ou nunca haveria 3 votos.
  if (pending.length && votes.length + pending.length >= 3 && now < room.stageEndsAt) return { wakeAt: room.stageEndsAt };

  const runtime: RuntimePlayer[] = players.map((player) => ({
    id: player.id, name: player.name, role: roles[player.id], status: player.status, coins: player.coins ?? 0,
    item: null, handcuffed: player.handcuffed === true, handcuffedRound: player.handcuffedRound, actedThisNight: false, usedItemThisTurn: false,
  }));
  const result = resolveVote(runtime, votes);
  const chosen = players.find((player) => player.id === result.eliminatedPlayerId);
  const cross = chosen ? slotOf(inventory[chosen.id], "cross") : null;
  const saved = cross ? chosen : undefined;
  const out = saved ? undefined : chosen;
  if (saved) tx.set(sub("inventory", saved.id), { [cross!]: null, note: "A Cruz livrou você do julgamento." }, { merge: true });
  if (out) {
    tx.update(sub("players", out.id), { status: "dead", coins: 0, handcuffed: false });
    tx.set(sub("inventory", out.id), { ...NO_ITEMS }, { merge: true });
  }
  if (!result.valid) {
    // Votação sem efeito: devolve a moeda de quem votou.
    for (const vote of votes) {
      const voter = players.find((player) => player.id === vote.voterId);
      if (voter) tx.update(sub("players", voter.id), { coins: Math.min(5, (voter.coins ?? 0) + 1) });
    }
  }
  for (const vote of votes) tx.delete(sub("votes", vote.voterId));
  const winner = winnerOf(runtime.map((player) => (player.id === out?.id ? { ...player, status: "dead" } : player)));
  const skipped = able.filter((player) => skips.has(player.id)).length;
  const text = saved ? crossSaved(saved.name) : voteMessage({ valid: result.valid, votes: votes.length, skips: skipped, eliminated: out?.name });
  record(tx, sub, room.round, voteLines(votes, runtime, text));
  update({
    ...(winner
      ? { phase: "finished", automaticStage: "finished", votingClosed: true, winner }
      : { phase: "night", automaticStage: "night_actions", votingClosed: false }),
    announcement: { round: room.round, text },
    ...(out ? { lastAction: { actionId: `vote-${room.round}-${out.id}`, type: "death", targetId: out.id, targetName: out.name, round: room.round } } : {}),
  });
  return { again: !winner };
}
