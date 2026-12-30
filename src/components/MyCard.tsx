import { useEffect, useRef, useState, type ReactNode } from "react";
import { CARD_BACK, cardImage, type PlayableRole } from "../domain/deck";
import { ROLE_LABELS } from "../domain/game";
import { getCharacterAbility } from "../domain/characterAbilities";
import type { TeamMember } from "../services/night";

export default function MyCard({ role, isDead = false, team = [], children }: { role: PlayableRole; isDead?: boolean; team?: TeamMember[]; children?: ReactNode }) {
  // Começa virada para ninguém ao lado ver sem querer.
  const [visible, setVisible] = useState(false);
  const ability = getCharacterAbility(role);
  // Avisa o dono quando o Coringa muda a carta dele.
  const [changed, setChanged] = useState(false);
  const previous = useRef(role);
  useEffect(() => {
    if (previous.current !== role) setChanged(true);
    previous.current = role;
  }, [role]);
  return (
    <div className="my-card">
      <button className={isDead ? "my-card-button is-dead" : "my-card-button"} type="button" onClick={() => { setVisible((value) => !value); setChanged(false); }} aria-label={visible ? "Esconder minha carta" : "Ver minha carta"}>
        <span className="card-art-wrap">
          <img src={visible ? cardImage(role) : CARD_BACK} alt={visible ? ROLE_LABELS[role] : "Carta virada"} />
          {isDead && (
            <span className="death-stamp" aria-label="Personagem morto">
              <span className="death-sigil" aria-hidden="true">✕</span>
              <strong>MORTO</strong>
              <small>A VIDA DESTA CARTA SE APAGOU</small>
            </span>
          )}
        </span>
      </button>
      <p className={isDead ? "card-status-dead" : ""}>{isDead ? "Personagem morto" : visible ? ROLE_LABELS[role] : "Toque na carta para ver"}</p>
      {changed && <p className="card-changed" role="alert">Sua carta mudou!{visible ? ` Agora você é ${ROLE_LABELS[role]}.` : " Toque para ver."}</p>}
      {visible && team.length > 0 && <p className="evil-team">Seu lado: {team.map((member) => `${member.name} (${ROLE_LABELS[member.role]})`).join(", ")}</p>}
      {visible && children}
      {visible && (
        <section className="character-ability" aria-live="polite">
          <h3>Habilidade</h3>
          <p>{ability.summary}</p>
          {ability.status === "defined" && <p className="setup-hint">Regra descrita no livro. Algumas habilidades ainda são resolvidas com o Mestre.</p>}
          {ability.status === "no_special_ability" && <p className="setup-hint">Este personagem não possui habilidade especial descrita.</p>}
          {ability.status === "in_development" && <p className="setup-hint">Personagem em desenvolvimento.</p>}
          {ability.pending && <p className="setup-hint">Pendente: {ability.pending}</p>}
        </section>
      )}
    </div>
  );
}
