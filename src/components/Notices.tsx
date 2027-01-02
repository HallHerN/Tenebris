import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { MASTER_URL } from "../services/aiMaster";
import { askPermission, currentPermission, postPush, pushSupported, subscribe } from "../services/push";

/** Liga este celular aos avisos da sala. Depois de permitido uma vez, registra sozinho. */
export default function Notices({ user, code }: { user: User; code: string }) {
  const [state, setState] = useState<"ask" | "busy" | "on" | "blocked" | "failed">(
    () => pushSupported() && Notification.permission === "granted" ? "busy" : "ask");

  async function register() {
    try {
      const answer = await postPush(user, "registrar", { code, subscription: await subscribe() });
      setState(answer.ok ? "on" : "failed");
    } catch {
      setState("failed");
    }
  }

  // A permissão costuma ser pedida ao entrar na sala; aqui só esperamos a resposta.
  useEffect(() => {
    if (!pushSupported()) return;
    let active = true;
    void currentPermission().then((permission) => {
      if (!active) return;
      if (permission === "granted") { setState("busy"); void register(); }
      else if (permission === "denied") setState("blocked");
    });
    return () => { active = false; };
  }, [code]);

  async function enable() {
    // O pedido de permissão precisa vir direto do toque no botão.
    if (await askPermission() !== "granted") return setState("blocked");
    setState("busy");
    await register();
  }

  if (!MASTER_URL || state === "on") return null;
  if (!pushSupported()) return <p className="setup-hint">Para receber avisos no iPhone (iOS 16.4 ou mais novo), instale o app na Tela de Início e abra por lá.</p>;
  return (
    <div className="notices">
      <button type="button" className="secondary-button wide-button" disabled={state === "busy"} onClick={enable}>
        {state === "busy" ? "Ativando avisos..." : "Ativar avisos neste celular"}
      </button>
      {state === "blocked" && <p className="setup-hint" role="status">As notificações estão bloqueadas. Libere nos ajustes do aparelho.</p>}
      {state === "failed" && <p className="setup-hint" role="status">Não deu para ativar. Tente de novo em um minuto.</p>}
    </div>
  );
}
