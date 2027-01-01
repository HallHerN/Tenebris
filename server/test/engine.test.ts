import { planDawn } from "../../src/domain/night";
import type { CharacterRole } from "../../src/domain/game";
import { sitsOutNight } from "../../src/domain/night";
import { planUse } from "../../src/domain/items";
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { step } from "../engine";

const projectId = "demo-tenebris-rules";
const app = initializeApp({ projectId });
const db = getFirestore(app);
const room = db.collection("rooms").doc("IAIAIA");
const get = async (path: string) => (await room.firestore.doc(`rooms/IAIAIA${path}`).get()).data()!;
const ids = ["p1", "p2", "p3", "p4", "p5"];
let now = 1_000_000;

beforeEach(async () => {
  await db.recursiveDelete(room);
  await room.set({ masterId: "p1", masterName: "p1", phase: "lobby", round: 0, mode: "ai", discussionMinutes: 1,
    startRequest: { counts: { devil: 1, peasant: 4 } } });
  for (const id of ids) await room.collection("players").doc(id).set({ name: id, coins: 0, status: "alive", handcuffed: false });
});
after(() => db.terminate());

async function advance() {
  let result = await step(db, "IAIAIA", now);
  while (result.again) result = await step(db, "IAIAIA", now);
  return result;
}
const openTurn = async () => (await room.collection("turns").where("state", "==", "open").get()).docs[0];
const roleOf = async (id: string) => (await get(`/roles/${id}`)).role;

test("uma partida completa: noite, dados, discussão, votação e vitória", async () => {
  await advance();
  // 1ª rodada: dados, compras sem discussão e só então a noite.
  assert.equal((await get("")).automaticStage, "day_dice");
  assert.equal((await get("")).round, 1);
  for (const id of ids) await room.collection("players").doc(id).update({ diceRound: 1, coins: 3 });
  await advance();
  assert.equal((await get("")).automaticStage, "shopping");
  assert.equal((await get("")).discussionStartedAt, undefined);
  await room.update({ enabledItems: ["scythe"] });
  await advance();
  assert.equal((await get("")).automaticStage, "shopping");
  now += 120_001;
  await advance();
  assert.equal((await get("")).automaticStage, "night_actions");
  const roles = await Promise.all(ids.map(roleOf));
  const devil = ids[roles.indexOf("devil")];
  const victim = ids.find((id) => id !== devil)!;

  // Quatro camponeses passam (um deles por estouro de tempo); o Diabo é o último.
  for (let i = 0; i < 4; i++) {
    const turn = await openTurn();
    assert.notEqual(turn.id, devil);
    if (i === 0) now += 120_001;
    else await turn.ref.update({ state: "sent", action: "pass", targetId: null });
    await advance();
  }
  const last = await openTurn();
  assert.equal(last.id, devil);
  await last.ref.update({ state: "sent", action: "kill", targetId: victim });
  await advance();
  assert.equal((await get(`/players/${victim}`)).status, "dead");
  assert.equal((await get("")).automaticStage, "day_dice");
  assert.equal((await get("")).round, 2);

  now += 120_001;
  await advance();
  assert.equal((await get("")).automaticStage, "shopping");
  now += 60_001;
  const alive = ids.filter((id) => id !== victim);
  for (const id of alive) await room.collection("players").doc(id).update({ coins: 2 });
  await advance();
  assert.equal((await get("")).automaticStage, "voting");

  for (const id of alive.filter((id) => id !== devil)) await room.collection("votes").doc(id).set({ voterId: id, targetId: devil });
  await room.collection("votes").doc(devil).set({ voterId: devil, targetId: alive.find((id) => id !== devil) });
  await advance();
  const end = await get("");
  assert.equal(end.phase, "finished");
  assert.equal(end.winner, "heroes");
});

test("sem Diabo a partida não começa", async () => {
  await room.update({ startRequest: { counts: { peasant: 5 } } });
  await advance();
  const data = await get("");
  assert.equal(data.phase, "lobby");
  assert.equal(data.startRequest, undefined);
});

test("votação sem 3 votos devolve a moeda e volta para a noite", async () => {
  await advance();
  await room.update({ round: 2, phase: "judgment", automaticStage: "voting", stageEndsAt: now + 120_000 });
  await room.collection("players").doc("p1").update({ coins: 1 });
  await room.collection("votes").doc("p1").set({ voterId: "p1", targetId: "p2" });
  now += 120_001;
  await step(db, "IAIAIA", now);
  assert.equal((await get("/players/p1")).coins, 2);
  assert.equal((await get("")).automaticStage, "night_actions");
});

/** Coloca a sala na noite com cartas escolhidas. */
async function nightWith(cards: string[]) {
  await advance();
  for (const [i, id] of ids.entries()) await room.collection("roles").doc(id).set({ role: cards[i] });
  await room.update({ phase: "night", automaticStage: "night_actions" });
}
/** Joga a noite: cada chamado faz o que estiver combinado, ou passa. */
async function playNight(choices: Record<string, [string, string]>) {
  const played: string[] = [];
  await advance();
  while ((await get("")).automaticStage === "night_actions") {
    const turn = await openTurn();
    const [action, targetId] = choices[turn.id] ?? ["pass", null];
    played.push(turn.id);
    await turn.ref.update({ state: "sent", action, targetId });
    await advance();
  }
  return played;
}

test("o tiro só vale ao amanhecer: quem foi atingido ainda joga naquela noite", async () => {
  await nightWith(["hunter", "angel", "devil", "peasant", "peasant"]);
  await room.collection("players").doc("p4").update({ status: "dead" });
  // random = 0: o Caçador (p1) é chamado antes do Anjo (p2).
  await advance();
  const first = await openTurn();
  const played = await playNight({ p1: ["shoot", "p2"], p2: ["revive", "p4"] });
  assert.ok(first);
  assert.ok(played.includes("p2"));
  assert.equal((await get("/players/p2")).status, "dead");
  assert.equal((await get("/players/p4")).status, "alive");
  assert.match((await get("")).announcement.text, /Amanheceu/);
});

test("a troca do Coringa vale na hora", async () => {
  await nightWith(["joker", "angel", "devil", "peasant", "peasant"]);
  for (let turn; (turn = (await advance(), await openTurn())).id !== "p1";) {
    await turn.ref.update({ state: "sent", action: "pass", targetId: null });
  }
  await (await openTurn()).ref.update({ state: "sent", action: "swap", targetId: "p2" });
  await advance();
  assert.equal((await get("/roles/p1")).role, "angel");
  assert.equal((await get("/roles/p2")).role, "peasant");
});

test("todos pulando, a discussão e a votação terminam com aviso", async () => {
  await advance();
  await room.update({ round: 2, phase: "day", automaticStage: "shopping", stageEndsAt: now + 300_000 });
  for (const id of ids) await room.collection("skips").doc(id).set({ round: 2, stage: "discussion" });
  await step(db, "IAIAIA", now);
  assert.equal((await get("")).automaticStage, "voting");
  assert.match((await get("")).announcement.text, /Discussão pulada/);
  for (const id of ids) await room.collection("players").doc(id).update({ coins: 2 });
  for (const id of ids) await room.collection("skips").doc(id).set({ round: 2, stage: "voting" });
  await step(db, "IAIAIA", now);
  assert.equal((await get("")).automaticStage, "night_actions");
  assert.match((await get("")).announcement.text, /Votação pulada/);
});

for (const [card, joker, target] of [["devil", "devil", "peasant"], ["worshipper", "peasant", "worshipper"]]) {
  test(`Coringa escolhe ${card}: ele vira ${joker} e o alvo fica ${target}`, async () => {
    await nightWith(["joker", card, card === "devil" ? "angel" : "devil", "peasant", "peasant"]);
    for (let turn; (turn = (await advance(), await openTurn())).id !== "p1";) {
      await turn.ref.update({ state: "sent", action: "pass", targetId: null });
    }
    await (await openTurn()).ref.update({ state: "sent", action: "swap", targetId: "p2" });
    await advance();
    assert.equal((await get("/roles/p1")).role, joker);
    assert.equal((await get("/roles/p2")).role, target);
  });
}

test("no Mestre IA, a Foice usada de dia mata e o pedido é apagado", async () => {
  await advance();
  await room.update({ round: 2, phase: "day", automaticStage: "shopping", stageEndsAt: now + 300_000 });
  const roles = await Promise.all(ids.map(roleOf));
  const [user, target] = ids.filter((_, index) => roles[index] !== "devil");
  await room.collection("inventory").doc(user).set({ item: "scythe" });
  await room.collection("uses").doc(user).set({ round: 2, item: "scythe", targetId: target });
  await advance();
  assert.equal((await get(`/players/${target}`)).status, "dead");
  assert.equal((await get(`/inventory/${user}`)).item, null);
  assert.equal((await room.collection("uses").get()).size, 0);
  assert.match((await get("")).announcement.text, /Foice/);
});

test("no Mestre IA, moedas passam de um jogador a outro sem ultrapassar 5", async () => {
  await advance();
  await room.update({ round: 2, phase: "day", automaticStage: "shopping", stageEndsAt: now + 300_000 });
  await room.collection("players").doc("p1").update({ coins: 3 });
  await room.collection("players").doc("p2").update({ coins: 4 });
  await room.collection("uses").doc("p1").set({ round: 2, item: "transfer", targetId: "p2", amount: 1 });
  await advance();
  assert.equal((await get("/players/p1")).coins, 2);
  assert.equal((await get("/players/p2")).coins, 5);
  await room.collection("uses").doc("p1").set({ round: 2, item: "transfer", targetId: "p2", amount: 1 });
  await advance();
  assert.equal((await get("/players/p1")).coins, 2);
});

const dayTwo = async () => {
  await advance();
  await room.update({ round: 2, phase: "day", automaticStage: "shopping", stageEndsAt: now + 300_000 });
};

test("o Rei que se revela abre a votação na hora", async () => {
  await dayTwo();
  await room.collection("roles").doc("p1").set({ role: "king" });
  await room.collection("uses").doc("p1").set({ round: 2, item: "king", targetId: "p1" });
  await step(db, "IAIAIA", now);
  assert.equal((await get("")).automaticStage, "voting");
  assert.match((await get("")).announcement.text, /Rei/);
});

test("a Cruz livra do julgamento e é gasta", async () => {
  await advance();
  await room.update({ round: 2, phase: "judgment", automaticStage: "voting", stageEndsAt: now + 1000 });
  for (const id of ids) await room.collection("players").doc(id).update({ coins: 2 });
  await room.collection("inventory").doc("p2").set({ item: "cross" });
  for (const id of ["p1", "p3", "p4"]) await room.collection("votes").doc(id).set({ voterId: id, targetId: "p2" });
  now += 1001;
  await step(db, "IAIAIA", now);
  assert.equal((await get("/players/p2")).status, "alive");
  assert.equal((await get("/inventory/p2")).item, null);
  assert.match((await get("")).announcement.text, /Cruz/);
});

for (const [item, saved] of [["rosary", "o Terço"], ["shield", "o Escudo"]]) {
  test(`à noite, ${saved} salva do Diabo`, async () => {
    await nightWith(["devil", "peasant", "peasant", "peasant", "peasant"]);
    const current = (await get("")).round;
    await room.collection("inventory").doc("p2").set(item === "rosary" ? { item } : { item: null, shieldRound: current });
    for (let turn; (turn = (await advance(), await openTurn())).id !== "p1";) {
      await turn.ref.update({ state: "sent", action: "pass", targetId: null });
    }
    await (await openTurn()).ref.update({ state: "sent", action: "kill", targetId: "p2" });
    await advance();
    assert.equal((await get("/players/p2")).status, "alive");
  });
}

test("Cartomante descobre ao amanhecer e o Eremita fica com a carta escolhida", async () => {
  await nightWith(["fortune_teller", "hermit", "devil", "peasant", "peasant"]);
  await room.update({ enabledItems: ["harp", "scythe", "key"] });
  await room.collection("pile").doc("stock").set({ counts: { harp: 1, scythe: 1, key: 1 } });
  let chosen = "";
  for (let turn; (turn = (await advance(), await openTurn())).id !== "p3";) {
    const data = turn.data();
    if (turn.id === "p2") chosen = data.options[1];
    const action = turn.id === "p1" ? ["divine", "hermit"] : turn.id === "p2" ? ["pick", chosen] : ["pass", null];
    await turn.ref.update({ state: "sent", action: action[0], targetId: action[1] });
  }
  await (await openTurn()).ref.update({ state: "sent", action: "skip", targetId: null });
  await advance();
  assert.match((await get("/inventory/p1")).note, /p2/);
  assert.equal((await get("/inventory/p2")).item, chosen);
});

test("a pilha é limitada: comprar retira, trocar devolve e, vazia, não cobra", async () => {
  await dayTwo();
  await room.collection("pile").doc("stock").set({ counts: { harp: 1 } });
  for (const id of ["p1", "p2"]) await room.collection("players").doc(id).update({ coins: 5 });
  await room.collection("inventory").doc("p1").set({ item: null });
  const buy = async (id: string) => {
    await room.collection("uses").doc(id).set({ round: 2, item: "buy", targetId: id });
    await advance();
  };
  await buy("p1");
  assert.equal((await get("/inventory/p1")).item, "harp");
  assert.equal((await get("/players/p1")).coins, 2);
  assert.equal((await get("/pile/stock")).counts.harp, 0);
  await buy("p2");
  assert.equal((await get("/players/p2")).coins, 5);
  assert.match((await get("/inventory/p2")).note, /acabou/);
});

test("carta usada é descartada e não volta para a pilha", async () => {
  await dayTwo();
  await room.collection("pile").doc("stock").set({ counts: { harp: 1, scales: 0 } });
  await room.collection("inventory").doc("p1").set({ item: "scales" });
  await room.collection("inventory").doc("p2").set({ item: "shield" });
  await room.collection("uses").doc("p1").set({ round: 2, item: "scales", targetId: "p2" });
  await advance();
  assert.equal((await get("/inventory/p1")).item, null);
  assert.equal((await get("/inventory/p2")).item, "harp");
  assert.deepEqual((await get("/pile/stock")).counts, { harp: 0, scales: 0, shield: 1 });
});

test("o Diabo algemado perde uma noite e não usa itens", () => {
  const devil = { handcuffed: true, handcuffedRound: 2 };
  assert.equal(sitsOutNight(devil, "devil", 2), true);
  assert.equal(sitsOutNight(devil, "devil", 3), false);
  assert.equal(sitsOutNight(devil, "soldier", 3), true);
  const plan = planUse({
    round: 3, request: { id: "d", round: 3, item: "key", targetId: "d" }, inventory: { d: { item: "key" } },
    players: [{ id: "d", name: "D", role: "devil", status: "alive", coins: 0, handcuffed: true }],
  });
  assert.equal(plan, null);
});

test("Necromante ergue um morto como Esqueleto, que bloqueia sem gastar a habilidade do outro", () => {
  const player = (id: string, role: CharacterRole, status: "alive" | "dead" = "alive") =>
    ({ id, name: id, role, status, coins: 0, handcuffed: false });
  const players = [player("d", "devil"), player("n", "necromancer"), player("a", "angel"), player("p", "peasant"), player("q", "peasant", "dead"), player("r", "peasant")];
  const raise = planDawn({
    round: 2, actionId: "x", players, inventory: {},
    turns: [{ id: "n", round: 2, state: "done", role: "necromancer", action: "raise", targetId: "q" }],
  });
  assert.deepEqual(raise.writes.find((write) => write.group === "roles")?.data, { role: "skeleton" });
  assert.ok(raise.team?.some((member) => member.id === "q" && member.role === "skeleton"));
  const block = planDawn({
    round: 3, actionId: "y", inventory: {},
    players: players.map((item) => (item.id === "q" ? { ...item, role: "skeleton" as const, status: "alive" as const, skeleton: true } : item.id === "r" ? { ...item, status: "dead" as const } : item)),
    turns: [
      { id: "q", round: 3, state: "done", role: "skeleton", action: "block", targetId: "a" },
      { id: "a", round: 3, state: "done", role: "angel", action: "revive", targetId: "r" },
    ],
  });
  assert.equal(block.writes.some((write) => write.data.reviveUsed === true || write.id === "r"), false);
  assert.ok(block.writes.some((write) => write.id === "q" && write.data.blockUsed === true));
});

test("a Bolsa abre o segundo espaço e o Tabuleiro chama um morto", () => {
  const who = (id: string, status: "alive" | "dead" = "alive") => ({ id, name: id, role: "peasant" as const, status, coins: 5, handcuffed: false });
  const players = [who("a"), who("b", "dead")];
  const bag = planUse({ round: 2, request: { id: "a", round: 2, item: "buy", targetId: "a" }, players, inventory: { a: { item: "harp" } }, pile: { bag: 1 } });
  assert.deepEqual(bag?.writes[1].data, { bag: true, note: "Você achou a Bolsa: agora pode guardar dois itens." });
  const second = planUse({ round: 2, request: { id: "a", round: 2, item: "buy", targetId: "a" }, players, inventory: { a: { item: "harp", bag: true } }, pile: { key: 1 } });
  assert.equal(second?.writes[1].data.item2, "key");
  const board = planUse({ round: 2, request: { id: "a", round: 2, item: "spirit_board", targetId: "b" }, players, inventory: { a: { item: "harp", item2: "spirit_board", bag: true } } });
  assert.deepEqual(board?.writes.map((write) => write.data), [{ item2: null, usedRound: 2 }, { speakingRound: 2 }]);
});

test("o histórico registra compra e uso de item", async () => {
  await dayTwo();
  await room.collection("pile").doc("stock").set({ counts: { harp: 1 } });
  await room.collection("players").doc("p1").update({ coins: 3 });
  await room.collection("uses").doc("p1").set({ round: 2, item: "buy", targetId: "p1" });
  await advance();
  const lines = (await room.collection("log").get()).docs.flatMap((entry) => entry.data().lines as string[]);
  assert.ok(lines.some((line) => line.includes("comprou: Harpa")));
});
