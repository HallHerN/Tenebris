import type { User } from "firebase/auth";
import { MASTER_URL } from "./aiMaster";

export const pushSupported = () => Boolean(MASTER_URL) && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

let asking: Promise<NotificationPermission> | null = null;

/** Pede a permissão uma vez só. Chame direto de um toque; quem já respondeu não vê nada. */
export function askPermission(): Promise<NotificationPermission> {
  if (!pushSupported()) return Promise.resolve("denied");
  if (Notification.permission !== "default") return Promise.resolve(Notification.permission);
  return asking ??= Promise.resolve(Notification.requestPermission()).finally(() => { asking = null; });
}

/** A resposta de um pedido ainda aberto, ou a permissão atual. */
export const currentPermission = (): Promise<NotificationPermission> => asking ?? Promise.resolve(Notification.permission);

const toBytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
const base = () => MASTER_URL!.replace(/\/$/, "");

/** Registro deste aparelho no serviço de notificações do navegador. Exige permissão já dada. */
export async function subscribe(): Promise<PushSubscription> {
  const answer = await fetch(`${base()}/aviso/chave`);
  if (!answer.ok) throw new Error("chave");
  const { publicKey } = await answer.json() as { publicKey: string };
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  return await pushManager.getSubscription()
    ?? await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) });
}

export async function postPush(user: User, path: "teste" | "registrar", body: unknown): Promise<Response> {
  return fetch(`${base()}/aviso/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
