import { test } from "node:test";
import assert from "node:assert/strict";
import { followNotices, type Audience, type Notice } from "../notify";

/** Banco de mentira: guarda quem está ouvindo e deixa o teste disparar as mudanças. */
function fake() {
  const listeners: Record<string, (snapshot: any) => void> = {};
  let room: any = { mode: "ai", phase: "day", round: 1 };
  const ref = {
    collection: (name: string) => ({ onSnapshot: (next: any) => { listeners[name] = next; return () => {}; } }),
    onSnapshot: (next: any) => { listeners.room = next; return () => {}; },
    get: async () => ({ data: () => room }),
  };
  const sent: [Audience, Notice][] = [];
  const stop = followNotices({ collection: () => ({ doc: () => ref }) } as any, "ABC", (_code, to, notice) => sent.push([to, notice]));
  const change = (type: string, id: string, data: object) => ({ type, doc: { id, data: () => data } });
  return {
    sent, stop,
    room: (data: object) => { room = data; listeners.room({ data: () => room }); },
    emit: (name: string, ...changes: ReturnType<typeof change>[]) => listeners[name]({ docChanges: () => changes }),
    change,
  };
}

test("avisa só quem começa a vez, uma vez cada", () => {
  const t = fake();
  t.emit("turns");
  t.emit("turns", t.change("added", "ana", { state: "open" }));
  t.emit("turns", t.change("modified", "ana", { state: "open" }));
  t.emit("turns", t.change("modified", "ana", { state: "done" }));
  t.emit("turns", t.change("added", "bia", { state: "done" }));
  assert.deepEqual(t.sent, [[["ana"], "screen"]]);
  t.stop();
});

test("troca de carta à noite acorda todos; ao amanhecer, não", async () => {
  const t = fake();
  t.emit("roles", t.change("added", "ana", {}));
  t.room({ mode: "ai", phase: "night", round: 1 });
  t.emit("roles", t.change("modified", "ana", {}));
  await new Promise((resolve) => setImmediate(resolve));
  t.room({ mode: "ai", phase: "day", round: 2 });
  t.emit("roles", t.change("modified", "ana", {}));
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(t.sent, [["all", "screen"]]);
  t.stop();
});

test("fim da discussão avisa os vivos uma vez", () => {
  const t = fake();
  t.room({ mode: "ai", phase: "day", round: 2, automaticStage: "shopping", discussionStartedAt: Date.now(), discussionMinutes: 5 });
  assert.deepEqual(t.sent, []);
  t.room({ mode: "ai", phase: "judgment", round: 2, automaticStage: "voting" });
  t.room({ mode: "ai", phase: "judgment", round: 2, automaticStage: "voting" });
  assert.deepEqual(t.sent, [["alive", "discussion"]]);
  t.stop();
});
