import { useState } from "react";
import { CARD_BACK, cardImage, type PlayableRole } from "../domain/deck";
import { ROLE_LABELS } from "../domain/game";

export default function MyCard({ role }: { role: PlayableRole }) {
  // Começa virada para ninguém ao lado ver sem querer.
  const [visible, setVisible] = useState(false);
  return (
    <div className="my-card">
      <button type="button" onClick={() => setVisible((value) => !value)} aria-label={visible ? "Esconder minha carta" : "Ver minha carta"}>
        <img src={visible ? cardImage(role) : CARD_BACK} alt={visible ? ROLE_LABELS[role] : "Carta virada"} />
      </button>
      <p>{visible ? ROLE_LABELS[role] : "Toque na carta para ver"}</p>
    </div>
  );
}
