import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { doc, getDoc, runTransaction, setDoc, updateDoc } from "firebase/firestore";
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
        item: null,
        handcuffed: false,
      });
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
  await assertSucceeds(updateDoc(doc(db, playerPath("p2")), {
    coins: 0,
    item: "harp",
  }));
});

test("compras não são permitidas enquanto os jogadores ainda estão rolando o D4", async () => {
  await seedRoom({ phase: "day", guidedStage: "day_dice" });
  const db = testEnv.authenticatedContext("p2").firestore();
  await assertFails(updateDoc(doc(db, playerPath("p2")), {
    coins: 0,
    item: "harp",
  }));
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
