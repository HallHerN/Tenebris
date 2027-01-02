import { useEffect, useState } from "react";
import { buzz } from "../services/feedback";

const SPIN = 1500;

/** O D4 rola na tela e para no valor que já foi sorteado. */
export default function DiceRoll({ value, onClose }: { value: number; onClose: () => void }) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [face, setFace] = useState(still ? value : 1);
  const [done, setDone] = useState(still);

  useEffect(() => {
    if (still) return;
    const spin = window.setInterval(() => setFace((current) => (current % 4) + 1), 90);
    const stop = window.setTimeout(() => {
      window.clearInterval(spin);
      setFace(value);
      setDone(true);
      buzz([120]);
    }, SPIN);
    return () => { window.clearInterval(spin); window.clearTimeout(stop); };
  }, [value, still]);

  return (
    <div className="dice-overlay" role="dialog" aria-modal="true" aria-label="Rolagem do D4" onClick={() => done && onClose()}>
      <div className={done ? "die is-done" : "die"}>
        <svg viewBox="0 0 200 180" width="220" height="198" aria-hidden="true">
          <polygon points="100,8 10,160 100,128" fill="#c99a3f" />
          <polygon points="100,8 190,160 100,128" fill="#9a6f24" />
          <polygon points="10,160 190,160 100,128" fill="#6f4c16" />
          <g fill="none" stroke="#2a1a06" strokeWidth="3" strokeLinejoin="round">
            <polygon points="100,8 10,160 190,160" /><path d="M100 8v120M10 160l90-32 90 32" />
          </g>
          <circle cx="100" cy="118" r="34" fill="#f6e7c1" stroke="#2a1a06" strokeWidth="3" />
          <text x="100" y="134" textAnchor="middle" fontSize="46" fontWeight="800" fill="#2a1a06" fontFamily="Georgia, serif">{face}</text>
        </svg>
      </div>
      <span className="die-shadow" aria-hidden="true" />
      <p role="status">{done ? `Você tirou ${value} no D4` : "Rolando..."}</p>
      {done && <button type="button" autoFocus onClick={onClose}>Continuar</button>}
    </div>
  );
}
