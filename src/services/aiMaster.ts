import { useEffect } from "react";

/** Endereço do serviço do Mestre IA. Sem ele o modo fica desabilitado. */
export const MASTER_URL: string | undefined = import.meta.env.VITE_MASTER_URL || undefined;

/** O plano grátis dorme sem visitas: enquanto há partida aberta, o site o mantém acordado. */
export function useKeepMasterAwake(active: boolean) {
  useEffect(() => {
    if (!active || !MASTER_URL) return;
    const ping = () => { fetch(MASTER_URL).catch(() => {}); };
    ping();
    const timer = setInterval(ping, 4 * 60 * 1000);
    return () => clearInterval(timer);
  }, [active]);
}
