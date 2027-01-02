/** Aviso por notificação: registro dos aparelhos, envio nas partidas e o teste do próprio jogador. */
import type { IncomingMessage, ServerResponse } from "node:http";
import { getAuth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import webpush, { type PushSubscription } from "web-push";
import type { Audience, Notice } from "./notify";

const SUBJECT = "https://tenebris-e5cs.onrender.com";
const DELAY = 10_000;
/** Só os serviços de notificação dos navegadores; o servidor não chama outro endereço. */
const HOSTS = [/^web\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
const waiting = new Set<string>();
let keys: Promise<{ publicKey: string; privateKey: string }> | undefined;

/** As chaves nascem no primeiro uso e ficam num documento que o app não consegue ler. */
function vapid(db: Firestore) {
  const doc = db.collection("config").doc("push");
  keys ??= db.runTransaction(async (tx) => {
    const saved = (await tx.get(doc)).data() as { publicKey: string; privateKey: string } | undefined;
    if (saved) return saved;
    const created = webpush.generateVAPIDKeys();
    tx.set(doc, created);
    return created;
  }).catch((error) => { keys = undefined; throw error; });
  return keys;
}

export function allowedEndpoint(endpoint: unknown): boolean {
  try {
    const url = new URL(String(endpoint));
    return url.protocol === "https:" && !url.port && HOSTS.some((host) => host.test(url.hostname));
  } catch { return false; }
}

const TEXT: Record<Notice | "test", string> = {
  turn: "Olhe sua tela, é sua vez de jogar",
  swap: "Olhe sua tela: sua carta pode ter mudado",
  discussion: "A discussão acabou, olhe sua tela",
  test: "Teste do Tenebris: os avisos estão funcionando",
};

async function deliver(db: Firestore, subscription: PushSubscription, notice: Notice | "test") {
  const { publicKey, privateKey } = await vapid(db);
  await webpush.sendNotification(subscription, JSON.stringify({ title: "Tenebris", body: TEXT[notice] }), {
    vapidDetails: { subject: SUBJECT, publicKey, privateKey }, TTL: 60, urgency: "high",
  });
}

/** Avisa os aparelhos registrados na sala; os que deixaram de existir são apagados. */
export async function sendNotice(db: Firestore, code: string, to: Audience, notice: Notice): Promise<void> {
  const room = db.collection("rooms").doc(code);
  let docs = (await room.collection("push").get()).docs;
  if (Array.isArray(to)) docs = docs.filter((item) => to.includes(item.id));
  else {
    const players = (await room.collection("players").get()).docs;
    const members = new Set(players.filter((item) => to === "all" || item.data().status === "alive").map((item) => item.id));
    docs = docs.filter((item) => members.has(item.id));
  }
  await Promise.all(docs.map((item) => deliver(db, item.data().subscription, notice).catch(async (error) => {
    if (error.statusCode === 404 || error.statusCode === 410) await item.ref.delete();
    else console.error("aviso", error.statusCode ?? error);
  })));
}

async function read(request: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 4000) throw new Error("Pedido grande demais.");
  }
  return body;
}

/** Devolve true quando o pedido era deste módulo. */
export function handlePush(db: Firestore | undefined, request: IncomingMessage, response: ServerResponse): boolean {
  const path = request.url?.split("?")[0];
  if (path !== "/aviso/chave" && path !== "/aviso/teste" && path !== "/aviso/registrar") return false;
  const reply = (status: number, body: object) => {
    response.writeHead(status, {
      "Content-Type": "application/json", "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
    });
    response.end(JSON.stringify(body));
  };
  void (async () => {
    if (request.method === "OPTIONS") return reply(204, {});
    if (!db) return reply(503, {});
    if (path === "/aviso/chave") return reply(200, { publicKey: (await vapid(db)).publicKey });
    let uid: string;
    try { uid = (await getAuth().verifyIdToken((request.headers.authorization ?? "").replace("Bearer ", ""))).uid; }
    catch { return reply(401, {}); }
    const body = JSON.parse(await read(request));
    const subscription = (path === "/aviso/registrar" ? body?.subscription : body) as PushSubscription;
    if (request.method !== "POST" || !allowedEndpoint(subscription?.endpoint)) return reply(400, {});
    if (path === "/aviso/registrar") {
      const code = String(body.code ?? "");
      if (!/^[A-Za-z0-9]{1,20}$/.test(code)) return reply(400, {});
      const room = db.collection("rooms").doc(code);
      if (!(await room.collection("players").doc(uid).get()).exists) return reply(403, {});
      await room.collection("push").doc(uid).set({ subscription: { endpoint: subscription.endpoint, keys: subscription.keys } });
      return reply(200, {});
    }
    if (waiting.has(uid)) return reply(429, {});
    waiting.add(uid);
    setTimeout(() => {
      waiting.delete(uid);
      deliver(db, subscription, "test").catch((error) => console.error("aviso", error.statusCode ?? error));
    }, DELAY);
    reply(202, {});
  })().catch((error) => { console.error("aviso", error); if (!response.headersSent) reply(500, {}); });
  return true;
}
