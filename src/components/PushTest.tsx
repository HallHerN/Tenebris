import { useState } from "react";
import type { User } from "firebase/auth";
import { MASTER_URL } from "../services/aiMaster";

const toBytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));

/** Teste da notificação neste aparelho, antes de usar o aviso nas partidas. */
export default function PushTest({ user }: { user: User }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  if (!MASTER_URL) return null;

  async function test() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      return setStatus("Este navegador não recebe avisos. No iPhone (iOS 16.4 ou mais novo), instale o app na Tela de Início e abra por lá.");
    }
    setBusy(true);
    try {
      // O pedido de permissão precisa vir direto do toque no botão.
      if (await Notification.requestPermission() !== "granted") {
        return setStatus("As notificações estão bloqueadas. Libere nos ajustes do aparelho e tente de novo.");
      }
      setStatus("Preparando... pode levar até um minuto.");
      const base = MASTER_URL!.replace(/\/$/, "");
      const answer = await fetch(`${base}/aviso/chave`);
      if (!answer.ok) throw new Error("chave");
      const { publicKey } = await answer.json() as { publicKey: string };
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription()
        ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) });
      const sent = await fetch(`${base}/aviso/teste`, {
        method: "POST",
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify(subscription),
      });
      if (sent.status === 429) return setStatus("Já há um aviso a caminho.");
      if (!sent.ok) throw new Error("envio");
      setStatus("O aviso chega em 10 segundos. Teste com o jogo aberto e depois com o celular bloqueado.");
    } catch {
      setStatus("Não deu para enviar o aviso. Tente de novo em um minuto.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="install-app">
      <button className="secondary-button" type="button" onClick={test} disabled={busy}>Testar aviso</button>
      {status && <p role="status">{status}</p>}
    </div>
  );
}
