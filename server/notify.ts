/** Decide quando avisar cada celular. Vale para o Mestre IA e para o mestre guiado. */
import type { Firestore } from "firebase-admin/firestore";

/** Quem recebe: uma lista de jogadores, quem está vivo ou a mesa inteira. */
export type Audience = string[] | "alive" | "all";
export type Notice = "turn" | "swap" | "discussion";
export type Send = (code: string, to: Audience, notice: Notice) => void;

type Data = Record<string, any>;
const MAX_AGE = 6 * 60 * 60 * 1000;

const talking = (room: Data) => room.round > 1 && (room.mode === "ai"
  ? room.automaticStage === "shopping"
  : room.phase === "day" && room.guidedStage === "shopping_discussion");

export function followNotices(db: Firestore, code: string, send: Send): () => void {
  const room = db.collection("rooms").doc(code);
  const fail = (error: Error) => console.error("aviso", code, error);
  const open = new Set<string>();
  let firstTurns = true;
  let firstRoles = true;
  let round: number | undefined;
  let timer: NodeJS.Timeout | undefined;

  const ring = () => { clearTimeout(timer); timer = undefined; round = undefined; send(code, "alive", "discussion"); };

  const stops = [
    room.collection("turns").onSnapshot((snapshot) => {
      for (const change of snapshot.docChanges()) {
        const id = change.doc.id;
        if (change.type === "removed" || change.doc.data().state !== "open") { open.delete(id); continue; }
        if (open.has(id)) continue;
        open.add(id);
        // No primeiro retrato (servidor reiniciado) não repete avisos antigos.
        if (!firstTurns) send(code, [id], "turn");
      }
      firstTurns = false;
    }, fail),
    room.collection("roles").onSnapshot((snapshot) => {
      const first = firstRoles;
      firstRoles = false;
      if (first || !snapshot.docChanges().some((change) => change.type === "modified")) return;
      // Carta mudando durante a noite é a troca do Coringa: a mesa inteira acorda.
      room.get().then((current) => { if (current.data()?.phase === "night") send(code, "all", "swap"); }).catch(fail);
    }, fail),
    room.onSnapshot((snapshot) => {
      const data = snapshot.data();
      if (!data) return;
      if (talking(data)) {
        const since: number | undefined = typeof data.discussionStartedAt === "number" ? data.discussionStartedAt : data.discussionStartedAt?.toMillis?.();
        if (round === data.round || !since) return;
        const remaining = since + (data.discussionMinutes ?? 5) * 60_000 - Date.now();
        if (remaining <= 0) return;
        clearTimeout(timer);
        round = data.round;
        timer = setTimeout(() => { clearTimeout(timer); timer = undefined; send(code, "alive", "discussion"); }, remaining);
      } else if (timer) {
        // A votação abriu antes do relógio acabar.
        if (data.phase === "finished") { clearTimeout(timer); timer = undefined; round = undefined; } else ring();
      }
    }, fail),
  ];
  return () => { clearTimeout(timer); stops.forEach((stop) => stop()); };
}

export function watchNotices(db: Firestore, send: Send): void {
  const active = new Map<string, () => void>();
  db.collection("rooms").where("phase", "in", ["lobby", "night", "day", "judgment"]).onSnapshot((snapshot) => {
    const wanted = new Set(snapshot.docs
      .filter((item) => Date.now() - (item.data().createdAt?.toMillis?.() ?? 0) < MAX_AGE)
      .map((item) => item.id));
    for (const [code, stop] of active) if (!wanted.has(code)) { stop(); active.delete(code); }
    for (const code of wanted) if (!active.has(code)) active.set(code, followNotices(db, code, send));
  }, (error) => { console.error(error); process.exit(1); });
}
