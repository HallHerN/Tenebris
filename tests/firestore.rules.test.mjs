import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deleteField, doc, getDoc, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";

let testEnv;

const roomCode = "ABC234";
const roomPath = `rooms/${roomCode}`;
const playerPath = (uid) => `${roomPath}/players/${uid}`;
const rolePath = (uid) => `${roomPath}/roles/${uid}`;
const inventoryPath = (uid) => `${roomPath}/inventory/${uid}`;
const votePath = (uid) => `${roomPath}/votes/${uid}`;

async function seedRoom(overrides = {}) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, roomPath), {
      masterId: "master",
      masterName: "Mestre",
      phase: "judgment",
      round: 1,
      mode: "guided",
      guidedStage: null,
      enabledItems: ["harp", "scythe"],
      votingClosed: false,
      ...overrides,
    });
    for (const uid of ["master", "p1", "p2", "p3"]) {
      await setDoc(doc(db, playerPath(uid)), {
        name: uid,
        joinedAt: new Date(),
        coins: 3,
        status: "alive",
        handcuffed: false,
      });
      await setDoc(doc(db, `${roomPath}/inventory/${uid}`), { item: null });
      await setDoc(doc(db, rolePath(uid)), { role: uid === "p1" ? "devil" : "peasant" });
    }
  });
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "demo-tenebris-rules",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  await testEnv.cleanup();
});

test("somente usuário autenticado consegue ler uma sala", async () => {
  await seedRoom();
  const anonymousDb = testEnv.unauthenticatedContext().firestore();
  const playerDb = testEnv.authenticatedContext("p2").firestore();
  await assertFails(getDoc(doc(anonymousDb, roomPath)));
  await assertSucceeds(getDoc(doc(playerDb, roomPath)));
});

test("papel secreto só pode ser lido pelo próprio jogador ou pelo Mestre", async () => {
  await seedRoom();
  const ownDb = testEnv.authenticatedContext("p1").firestore();
  const otherDb = testEnv.authenticatedContext("p2").firestore();
  const masterDb = testEnv.authenticatedContext("master").firestore();
  await assertSucceeds(getDoc(doc(ownDb, rolePath("p1"))));
  await assertFails(getDoc(doc(otherDb, rolePath("p1"))));
  await assertSucceeds(getDoc(doc(masterDb, rolePath("p1"))));
});

test("voto válido desconta exatamente uma moeda e cria um único voto", async () => {
  await seedRoom();
  const db = testEnv.authenticatedContext("p2").firestore();
  await assertSucceeds(runTransaction(db, async (transaction) => {
    const room = await transaction.get(doc(db, roomPath));
    const voter = await transaction.get(doc(db, playerPath("p2")));
    const target = await transaction.get(doc(db, playerPath("p1")));
    const existingVote = await transaction.get(doc(db, votePath("p2")));
    assert.equal(room.data().phase, "judgment");
    assert.equal(voter.data().coins, 3);
    assert.equal(target.data().status, "alive");
    assert.equal(existingVote.exists(), false);
    transaction.update(doc(db, playerPath("p2")), { coins: 2 });
    transaction.set(doc(db, votePath("p2")), {
      voterId: "p2",
      targetId: "p1",
      createdAt: new Date(),
    });
  }));
});

test("voto é bloqueado depois que o Mestre fecha a votação", async () => {
  await seedRoom({ votingClosed: true });
  const db = testEnv.authenticatedContext("p2").firestore();
  await assertFails(runTransaction(db, async (transaction) => {
    await transaction.get(doc(db, roomPath));
    await transaction.get(doc(db, playerPath("p2")));
    await transaction.get(doc(db, playerPath("p1")));
    await transaction.get(doc(db, votePath("p2")));
    transaction.update(doc(db, playerPath("p2")), { coins: 2 });
    transaction.set(doc(db, votePath("p2")), {
      voterId: "p2",
      targetId: "p1",
      createdAt: new Date(),
    });
  }));
});

test("rolagem de D4 só é permitida na etapa day_dice e uma vez por rodada", async () => {
  await seedRoom({ phase: "day", guidedStage: "day_dice" });
  const db = testEnv.authenticatedContext("p2").firestore();
  await assertSucceeds(updateDoc(doc(db, playerPath("p2")), {
    coins: 5,
    diceRoll: 2,
    diceRound: 1,
  }));
  await assertFails(updateDoc(doc(db, playerPath("p2")), {
    coins: 5,
    diceRoll: 2,
    diceRound: 1,
  }));
});

test("rolagem de D4 é negada depois que compras e discussão são abertas", async () => {
  await seedRoom({ phase: "day", guidedStage: "shopping_discussion" });
  const db = testEnv.authenticatedContext("p2").firestore();
  await assertFails(updateDoc(doc(db, playerPath("p2")), {
    coins: 5,
    diceRoll: 2,
    diceRound: 1,
  }));
});

test("jogador não pode alterar o papel secreto de outro jogador", async () => {
  await seedRoom({ phase: "lobby" });
  const db = testEnv.authenticatedContext("p2").firestore();
  await assertFails(updateDoc(doc(db, rolePath("p1")), { role: "peasant" }));
});


test("compras são permitidas ao mesmo tempo que a discussão, depois das rolagens", async () => {
  await seedRoom({ phase: "day", guidedStage: "shopping_discussion" });
  const db = testEnv.authenticatedContext("p2").firestore();
  await testEnv.withSecurityRulesDisabled((context) => updateDoc(doc(context.firestore(), playerPath("p2")), { coins: 3 }));
  await assertSucceeds(setDoc(doc(db, usePath("p2")), { round: 1, item: "buy", targetId: "p2" }));
});

test("compras não são permitidas enquanto os jogadores ainda estão rolando o D4", async () => {
  await seedRoom({ phase: "day", guidedStage: "day_dice" });
  const db = testEnv.authenticatedContext("p2").firestore();
  await testEnv.withSecurityRulesDisabled((context) => updateDoc(doc(context.firestore(), playerPath("p2")), { coins: 3 }));
  await assertFails(setDoc(doc(db, usePath("p2")), { round: 1, item: "buy", targetId: "p2" }));
});


test("Mestre pode publicar metadados de morte para sincronizar o efeito visual", async () => {
  await seedRoom();
  const masterDb = testEnv.authenticatedContext("master").firestore();
  await assertSucceeds(updateDoc(doc(masterDb, roomPath), {
    lastAction: {
      actionId: "death-1-p2",
      type: "death",
      targetId: "p2",
      targetName: "p2",
      round: 1,
    },
  }));
});

test("jogador não pode publicar eventos de morte na sala", async () => {
  await seedRoom();
  const playerDb = testEnv.authenticatedContext("p2").firestore();
  await assertFails(updateDoc(doc(playerDb, roomPath), {
    lastAction: {
      actionId: "death-1-p2",
      type: "death",
      targetId: "p2",
      targetName: "p2",
      round: 1,
    },
  }));
});

test("inventário é privado: só o dono e o Mestre guia leem", async () => {
  await seedRoom();
  await assertSucceeds(getDoc(doc(testEnv.authenticatedContext("p2").firestore(), inventoryPath("p2"))));
  await assertFails(getDoc(doc(testEnv.authenticatedContext("p3").firestore(), inventoryPath("p2"))));
  await assertSucceeds(getDoc(doc(testEnv.authenticatedContext("master").firestore(), inventoryPath("p2"))));
});

test("jogador não ganha item sem pagar", async () => {
  await seedRoom({ phase: "day", guidedStage: "shopping_discussion" });
  const db = testEnv.authenticatedContext("p2").firestore();
  await assertFails(updateDoc(doc(db, inventoryPath("p2")), { item: "harp" }));
});

test("chamada noturna: só o chamado responde, e uma vez", async () => {
  await seedRoom({ phase: "night" });
  const master = testEnv.authenticatedContext("master").firestore();
  await assertSucceeds(setDoc(doc(master, `${roomPath}/turns/p2`), { round: 1, state: "open", action: null, targetId: null }));
  const other = testEnv.authenticatedContext("p3").firestore();
  await assertFails(getDoc(doc(other, `${roomPath}/turns/p2`)));
  const called = testEnv.authenticatedContext("p2").firestore();
  await assertSucceeds(updateDoc(doc(called, `${roomPath}/turns/p2`), { state: "sent", action: "pass", targetId: null }));
  await assertFails(updateDoc(doc(called, `${roomPath}/turns/p2`), { action: "kill", targetId: "p3" }));
});

test("só o Diabo, o Adorador e o Mestre veem o time do mal", async () => {
  await seedRoom();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `${roomPath}/team/evil`), { members: [] });
  });
  await assertSucceeds(getDoc(doc(testEnv.authenticatedContext("p1").firestore(), `${roomPath}/team/evil`)));
  await assertFails(getDoc(doc(testEnv.authenticatedContext("p2").firestore(), `${roomPath}/team/evil`)));
});

test("Mestre cobra só 1 moeda, e apenas à noite, no julgamento do Caçador", async () => {
  await seedRoom({ phase: "night" });
  const master = testEnv.authenticatedContext("master").firestore();
  await assertFails(updateDoc(doc(master, playerPath("p2")), { coins: 0 }));
  await assertSucceeds(updateDoc(doc(master, playerPath("p2")), { coins: 2 }));
});

test("tempo de discussão precisa ficar entre 1 e 60 minutos", async () => {
  await seedRoom({ phase: "lobby" });
  const master = testEnv.authenticatedContext("master").firestore();
  await assertFails(updateDoc(doc(master, roomPath), { discussionMinutes: 0 }));
  await assertSucceeds(updateDoc(doc(master, roomPath), { discussionMinutes: 6 }));
});

test("criar sala, entrar e iniciar a partida como o site faz", async () => {
  const master = testEnv.authenticatedContext("master").firestore();
  const player = testEnv.authenticatedContext("p1").firestore();
  await assertSucceeds(setDoc(doc(master, roomPath), {
    masterId: "master", masterName: "teste1", phase: "lobby", round: 0, createdAt: serverTimestamp(),
  }));
  await assertSucceeds(setDoc(doc(player, playerPath("p1")), {
    name: "teste2", joinedAt: serverTimestamp(), coins: 0, status: "alive", handcuffed: false,
  }));

  const batch = writeBatch(master);
  batch.set(doc(master, rolePath("p1")), { role: "devil" });
  batch.set(doc(master, inventoryPath("p1")), { item: null });
  batch.set(doc(master, `${roomPath}/team/evil`), { members: [{ id: "p1", role: "devil", name: "teste2" }] });
  batch.update(doc(master, roomPath), {
    phase: "day", round: 1, mode: "guided", automaticStage: null, guidedStage: "day_dice",
    enabledItems: ["harp", "scythe", "handcuffs", "key", "censer"], discussionMinutes: 5,
  });
  await assertSucceeds(batch.commit());
});

test("no modo IA o criador não espia nem mexe na partida", async () => {
  await seedRoom({ mode: "ai", phase: "night", automaticStage: "night_actions" });
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `${roomPath}/turns/p1`), { round: 1, state: "open", action: null, targetId: null });
    await setDoc(doc(context.firestore(), `${roomPath}/team/evil`), { members: [] });
  });
  const creator = testEnv.authenticatedContext("master").firestore();
  await assertFails(getDoc(doc(creator, rolePath("p1"))));
  await assertFails(getDoc(doc(creator, inventoryPath("p1"))));
  await assertFails(getDoc(doc(creator, `${roomPath}/turns/p1`)));
  await assertFails(getDoc(doc(creator, `${roomPath}/team/evil`)));
  await assertFails(updateDoc(doc(creator, roomPath), { mode: "guided" }));
  await assertFails(updateDoc(doc(creator, playerPath("p2")), { status: "dead", coins: 0, handcuffed: false }));
});

test("pular só na etapa aberta, na rodada atual e em nome próprio", async () => {
  await seedRoom({ phase: "judgment" });
  const player = testEnv.authenticatedContext("p2").firestore();
  await assertFails(setDoc(doc(player, `${roomPath}/skips/p3`), { round: 1, stage: "voting" }));
  await assertFails(setDoc(doc(player, `${roomPath}/skips/p2`), { round: 1, stage: "discussion" }));
  await assertSucceeds(setDoc(doc(player, `${roomPath}/skips/p2`), { round: 1, stage: "voting" }));
});

test("só o Mestre guia troca cartas, e apenas à noite", async () => {
  await seedRoom({ phase: "night" });
  const master = testEnv.authenticatedContext("master").firestore();
  const player = testEnv.authenticatedContext("p2").firestore();
  await assertFails(updateDoc(doc(player, rolePath("p2")), { role: "devil" }));
  await assertSucceeds(updateDoc(doc(master, rolePath("p2")), { role: "joker" }));
});

test("a troca do Coringa, como o Mestre guia grava, passa nas regras", async () => {
  await seedRoom({ phase: "night" });
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, rolePath("p1")), { role: "joker" });
    await setDoc(doc(db, rolePath("p2")), { role: "angel" });
    await setDoc(doc(db, `${roomPath}/team/evil`), { members: [] });
    await setDoc(doc(db, `${roomPath}/turns/p1`), { round: 1, state: "sent", role: "joker", action: "swap", targetId: "p2" });
  });
  const master = testEnv.authenticatedContext("master").firestore();
  await assertSucceeds(runTransaction(master, async (transaction) => {
    await transaction.get(doc(master, roomPath));
    for (const id of ["p1", "p2"]) {
      await transaction.get(doc(master, playerPath(id)));
      await transaction.get(doc(master, rolePath(id)));
      await transaction.get(doc(master, inventoryPath(id)));
    }
    await transaction.get(doc(master, `${roomPath}/turns/p1`));
    transaction.set(doc(master, rolePath("p1")), { role: "angel" }, { merge: true });
    transaction.set(doc(master, rolePath("p2")), { role: "peasant" }, { merge: true });
    transaction.set(doc(master, `${roomPath}/turns/p1`), { state: "done" }, { merge: true });
    transaction.set(doc(master, `${roomPath}/team/evil`), { members: [] });
  }));
});

const usePath = (uid) => `${roomPath}/uses/${uid}`;
const day = { phase: "day", guidedStage: "shopping_discussion" };
const give = (uid, data) => testEnv.withSecurityRulesDisabled((context) => setDoc(doc(context.firestore(), inventoryPath(uid)), data));

test("só quem tem o item pede para usá-lo, de dia", async () => {
  await seedRoom(day);
  await give("p2", { item: "scythe" });
  const owner = testEnv.authenticatedContext("p2").firestore();
  const other = testEnv.authenticatedContext("p3").firestore();
  const request = { round: 1, item: "scythe", targetId: "p1" };
  await assertFails(setDoc(doc(other, usePath("p3")), request));
  await assertFails(setDoc(doc(other, usePath("p2")), request));
  await assertSucceeds(setDoc(doc(owner, usePath("p2")), request));
  await give("p2", { item: "scythe", usedRound: 1 });
  await assertFails(setDoc(doc(owner, usePath("p2")), request));
});

test("algemado só pede para libertar a si mesmo", async () => {
  await seedRoom(day);
  await testEnv.withSecurityRulesDisabled((context) => updateDoc(doc(context.firestore(), playerPath("p2")), { handcuffed: true, coins: 4 }));
  const player = testEnv.authenticatedContext("p2").firestore();
  await assertFails(setDoc(doc(player, usePath("p2")), { round: 1, item: "release", targetId: "p3" }));
  await assertSucceeds(setDoc(doc(player, usePath("p2")), { round: 1, item: "release", targetId: "p2" }));
});

test("o Mestre guia aplica a Chave durante o dia", async () => {
  await seedRoom({ ...day, enabledItems: ["key"] });
  await give("p2", { item: "key" });
  const master = testEnv.authenticatedContext("master").firestore();
  await assertSucceeds(runTransaction(master, async (transaction) => {
    transaction.set(doc(master, inventoryPath("p2")), { item: "handcuffs", usedRound: 1, note: "A Algema é sua." }, { merge: true });
    transaction.set(doc(master, playerPath("p3")), { handcuffed: true }, { merge: true });
    transaction.update(doc(master, roomPath), { announcement: { round: 1, text: "p3 foi algemado." } });
  }));
  await assertSucceeds(updateDoc(doc(master, playerPath("p3")), { handcuffed: false }));
});

for (const mode of ["guided", "ai"]) {
  test(`admin reinicia a sala encerrada (${mode}), e só depois do fim`, async () => {
    await seedRoom({ phase: "day", mode, winner: "heroes" });
    const master = testEnv.authenticatedContext("master").firestore();
    const player = testEnv.authenticatedContext("p2").firestore();
    const reset = (db) => {
      const batch = writeBatch(db);
      for (const uid of ["master", "p1", "p2", "p3"]) {
        for (const group of ["roles", "inventory", "turns", "votes", "skips", "uses"]) batch.delete(doc(db, `${roomPath}/${group}/${uid}`));
      }
      batch.delete(doc(db, `${roomPath}/team/evil`));
      for (const uid of ["p1", "p2", "p3"]) batch.update(doc(db, playerPath(uid)), { coins: 0, status: "alive", handcuffed: false, diceRound: deleteField() });
      batch.delete(doc(db, playerPath("master")));
      batch.update(doc(db, roomPath), { phase: "lobby", round: 0, createdAt: serverTimestamp(), mode: deleteField(), winner: deleteField(), guidedStage: deleteField() });
      return batch.commit();
    };
    await assertFails(reset(master));
    await testEnv.withSecurityRulesDisabled((context) => updateDoc(doc(context.firestore(), roomPath), { phase: "finished" }));
    await assertFails(reset(player));
    await assertSucceeds(reset(master));
  });
}


test("pedido de transferência não passa do saldo, e o Mestre guia a aplica", async () => {
  await seedRoom({ phase: "day", guidedStage: "shopping_discussion" });
  const player = testEnv.authenticatedContext("p2").firestore();
  const request = { round: 1, item: "transfer", targetId: "p3", amount: 4 };
  await assertFails(setDoc(doc(player, usePath("p2")), request));
  await assertSucceeds(setDoc(doc(player, usePath("p2")), { ...request, amount: 2 }));
  const master = testEnv.authenticatedContext("master").firestore();
  await assertSucceeds(runTransaction(master, async (transaction) => {
    transaction.set(doc(master, playerPath("p2")), { coins: 1 }, { merge: true });
    transaction.set(doc(master, playerPath("p3")), { coins: 5 }, { merge: true });
    transaction.delete(doc(master, usePath("p2")));
  }));
});

test("só o Rei pede julgamento, e a partir do 2º dia", async () => {
  await seedRoom({ phase: "day", guidedStage: "shopping_discussion", round: 2 });
  await testEnv.withSecurityRulesDisabled((context) => setDoc(doc(context.firestore(), rolePath("p2")), { role: "king" }));
  const king = testEnv.authenticatedContext("p2").firestore();
  const other = testEnv.authenticatedContext("p3").firestore();
  await assertFails(setDoc(doc(other, usePath("p3")), { round: 2, item: "king", targetId: "p3" }));
  await assertSucceeds(setDoc(doc(king, usePath("p2")), { round: 2, item: "king", targetId: "p2" }));
});

test("o Mestre guia grava os efeitos das cartas novas à noite e no julgamento", async () => {
  await seedRoom({ phase: "night" });
  const master = testEnv.authenticatedContext("master").firestore();
  await assertSucceeds(updateDoc(doc(master, inventoryPath("p2")), { item: "harp", note: "Você ficou com: Harpa." }));
  await assertSucceeds(setDoc(doc(master, `${roomPath}/turns/p2`), { round: 1, state: "open", role: "hermit", action: null, targetId: null, options: ["harp", "scythe"] }));
  await testEnv.withSecurityRulesDisabled((context) => updateDoc(doc(context.firestore(), roomPath), { phase: "judgment" }));
  await assertSucceeds(updateDoc(doc(master, inventoryPath("p2")), { item: null, note: "A Cruz livrou você." }));
});

test("comprar é um pedido: ninguém mexe no próprio item nem vê a pilha", async () => {
  await seedRoom({ phase: "day", guidedStage: "shopping_discussion" });
  const player = testEnv.authenticatedContext("p2").firestore();
  const master = testEnv.authenticatedContext("master").firestore();
  await assertFails(updateDoc(doc(player, inventoryPath("p2")), { item: "harp" }));
  await assertSucceeds(setDoc(doc(master, `${roomPath}/pile/stock`), { counts: { harp: 2 } }));
  await assertFails(getDoc(doc(player, `${roomPath}/pile/stock`)));
  await assertSucceeds(setDoc(doc(player, usePath("p2")), { round: 1, item: "buy", targetId: "p2" }));
});

test("ninguém compra item à noite, nem quem acabou de reviver", async () => {
  await seedRoom({ phase: "night" });
  await testEnv.withSecurityRulesDisabled((context) => updateDoc(doc(context.firestore(), playerPath("p2")), { coins: 3, revivedRound: 1 }));
  const player = testEnv.authenticatedContext("p2").firestore();
  await assertFails(setDoc(doc(player, usePath("p2")), { round: 1, item: "buy", targetId: "p2" }));
});

test("o histórico é só do Mestre guia até a partida acabar", async () => {
  await seedRoom({ phase: "day" });
  const master = testEnv.authenticatedContext("master").firestore();
  const player = testEnv.authenticatedContext("p2").firestore();
  await assertSucceeds(setDoc(doc(master, `${roomPath}/log/a`), { round: 1, at: 1, lines: ["x"] }));
  await assertFails(getDoc(doc(player, `${roomPath}/log/a`)));
  await testEnv.withSecurityRulesDisabled((context) => updateDoc(doc(context.firestore(), roomPath), { phase: "finished" }));
  await assertSucceeds(getDoc(doc(player, `${roomPath}/log/a`)));
});
