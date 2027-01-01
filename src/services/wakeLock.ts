import { useEffect } from "react";

/** Mantém a tela acesa durante a partida, para sons e avisos não falharem. */
export function useScreenAwake(active: boolean): void {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const request = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then((sentinel) => {
        if (stopped) void sentinel.release();
        else lock = sentinel;
      }).catch(() => { /* bateria fraca ou sem permissão */ });
    };
    request();
    // O sistema solta a trava quando o app sai da frente.
    document.addEventListener("visibilitychange", request);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, [active]);
}
