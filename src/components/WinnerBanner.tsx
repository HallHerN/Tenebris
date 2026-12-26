import { useState } from "react";
import { createPortal } from "react-dom";
import type { Winner } from "../domain/night";

/** Aviso de fim de jogo em tela cheia; depois de fechado, fica um quadro grande na sala. */
export default function WinnerBanner({ winner }: { winner: Winner }) {
  const [open, setOpen] = useState(true);
  const title = winner === "heroes" ? "Vitória da Vila" : "Vitória do Diabo";
  const text = winner === "heroes" ? "O Diabo foi eliminado. A vila está salva." : "A escuridão tomou a vila.";
  return (
    <>
      <div className={`winner-box ${winner}`}><strong>{title}</strong></div>
      {/* Fora do painel: a animação dele prenderia o "fixed" e cortaria o aviso. */}
      {open && createPortal(
        <div className={`winner-overlay ${winner}`} role="alertdialog" aria-label={title}>
          <span aria-hidden="true">{winner === "heroes" ? "☀" : "♆"}</span>
          <h2>{title}</h2>
          <p>{text}</p>
          <button type="button" onClick={() => setOpen(false)}>Ver a sala</button>
        </div>,
        document.body,
      )}
    </>
  );
}
