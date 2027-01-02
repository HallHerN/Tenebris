/** Serviço do Mestre IA: acompanha as salas automáticas e chama o motor. */
import { createServer } from "node:http";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { step } from "./engine";
import { handlePush, sendNotice } from "./push";
import { watchNotices } from "./notify";

const key = process.env.FIREBASE_SERVICE_ACCOUNT;

/** Salas abandonadas deixam de ser acompanhadas depois deste tempo. */
const MAX_AGE = 6 * 60 * 60 * 1000;
const active = new Map<string, () => void>();
let db: Firestore;

function follow(code: string): () => void {
  let timer: NodeJS.Timeout | undefined;
  let running = false;
  let dirty = false;
  let stopped = false;
  async function run() {
    if (running) { dirty = true; return; }
    running = true;
    clearTimeout(timer);
    try {
      let result;
      do { dirty = false; result = await step(db, code); } while (!stopped && (result.again || dirty));
      if (!stopped && result.wakeAt) timer = setTimeout(run, Math.max(0, result.wakeAt - Date.now()) + 200);
    } catch (error) {
      console.error(code, error);
      if (!stopped) timer = setTimeout(run, 5000);
    } finally {
      running = false;
    }
  }
  const room = db.collection("rooms").doc(code);
  const fail = (error: Error) => console.error(code, error);
  const listeners = [room.onSnapshot(run, fail), ...["players", "turns", "votes", "skips", "uses"].map((name) => room.collection(name).onSnapshot(run, fail))];
  return () => { stopped = true; clearTimeout(timer); listeners.forEach((stop) => stop()); };
}

function watchRooms() {
  db.collection("rooms").where("mode", "==", "ai").where("phase", "in", ["lobby", "night", "day", "judgment"]).onSnapshot((snapshot) => {
    const wanted = new Set(snapshot.docs
      .filter((item) => Date.now() - (item.data().createdAt?.toMillis?.() ?? 0) < MAX_AGE)
      .map((item) => item.id));
    for (const [code, stop] of active) if (!wanted.has(code)) { stop(); active.delete(code); }
    for (const code of wanted) if (!active.has(code)) active.set(code, follow(code));
  }, (error) => { console.error(error); process.exit(1); });
}

// Sem a chave o serviço sobe mesmo assim e avisa o que falta.
if (key) {
  initializeApp({ credential: cert(JSON.parse(key)) });
  db = getFirestore();
  watchRooms();
  watchNotices(db, (code, to, notice) => { sendNotice(db, code, to, notice).catch((error) => console.error("aviso", code, error)); });
} else {
  console.warn("Defina a variável FIREBASE_SERVICE_ACCOUNT.");
}

// Com os celulares bloqueados ninguém visita o site; o serviço visita a si mesmo enquanto há partida.
const publicUrl = process.env.RENDER_EXTERNAL_URL;
if (publicUrl) setInterval(() => { if (active.size) fetch(publicUrl).catch(() => {}); }, 5 * 60 * 1000);

createServer((request, response) => {
  if (handlePush(db, request, response)) return;
  response.writeHead(200, { "Content-Type": "text/plain", "Access-Control-Allow-Origin": "*" });
  response.end(key ? "Mestre Tenebris no ar" : "Mestre Tenebris aguardando a chave do Firebase");
}).listen(Number(process.env.PORT ?? 3000));
