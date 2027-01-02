/** Aviso por notificação. Por enquanto, só o teste que o jogador pede no próprio aparelho. */
import type { IncomingMessage, ServerResponse } from "node:http";
import { getAuth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import webpush, { type PushSubscription } from "web-push";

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
  if (path !== "/aviso/chave" && path !== "/aviso/teste") return false;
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
    const subscription = JSON.parse(await read(request)) as PushSubscription;
    if (request.method !== "POST" || !allowedEndpoint(subscription?.endpoint)) return reply(400, {});
    if (waiting.has(uid)) return reply(429, {});
    const { publicKey, privateKey } = await vapid(db);
    waiting.add(uid);
    setTimeout(() => {
      waiting.delete(uid);
      webpush.sendNotification(subscription, JSON.stringify({ title: "Tenebris", body: "Olhe sua tela" }), {
        vapidDetails: { subject: SUBJECT, publicKey, privateKey }, TTL: 60, urgency: "high",
      }).catch((error) => console.error("aviso", error.statusCode ?? error));
    }, DELAY);
    reply(202, {});
  })().catch((error) => { console.error("aviso", error); if (!response.headersSent) reply(500, {}); });
  return true;
}
