import { useEffect, useRef, useState } from "react";
import { buzz } from "../services/feedback";

/** O D4 rola na tela e para no valor que já foi sorteado. */
export default function DiceRoll({ value, onClose }: { value: number; onClose: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState(false);
  const [flat, setFlat] = useState(false);

  useEffect(() => {
    let dispose: (() => void) | undefined;
    let gone = false;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const settle = () => { setDone(true); buzz([120]); };
    import("./dice3d")
      .then(({ rollDie }) => { if (!gone && stage.current) dispose = rollDie(stage.current, value, still, settle); })
      // Aparelho sem 3D ou download falho: mostra só o número.
      .catch(() => { if (!gone) { setFlat(true); setDone(true); } });
    return () => { gone = true; dispose?.(); };
  }, [value]);

  return (
    <div className="dice-overlay" role="dialog" aria-modal="true" aria-label="Rolagem do D4" onClick={() => done && onClose()}>
      <div className="die-stage" ref={stage} aria-hidden="true">{flat && <strong className="die-flat">{value}</strong>}</div>
      <p role="status">{done ? `Você tirou ${value} no D4` : "Rolando..."}</p>
      <button type="button" className={done ? "" : "is-waiting"} disabled={!done} onClick={onClose}>Continuar</button>
    </div>
  );
}
