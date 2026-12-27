import { useState } from "react";
import type { PlayableRole } from "../domain/deck";
import type { NightActionType } from "../domain/night";
import type { RoomPlayer } from "../services/rooms";

const PROMPTS: Partial<Record<PlayableRole, { text: string; action: NightActionType; button: string; skip: string }>> = {
  angel: { text: "Quem você quer trazer de volta? Só pode uma vez na partida.", action: "revive", button: "Reviver", skip: "Não usar" },
  soldier: { text: "Quem você quer proteger esta noite?", action: "protect", button: "Proteger", skip: "Não usar" },
  hunter: { text: "Quer atirar em alguém? O tiro vale ao amanhecer; se errar o Diabo, a vila vota em você.", action: "shoot", button: "Atirar", skip: "Não atirar" },
  joker: { text: "Com quem quer trocar de carta? A troca vale na hora.", action: "swap", button: "Trocar", skip: "Não trocar" },
  devil: { text: "Escolha quem assassinar.", action: "kill", button: "Assassinar", skip: "Não matar (só uma vez na partida)" },
};

const MANUAL: Partial<Record<PlayableRole, string>> = {
  fortune_teller: "Faça sua mímica para o Mestre.",
  hermit: "Resolva a escolha do item com o Mestre.",
};

export default function NightTurn({ role, me, players, skipUsed, reviveUsed, busy, onSubmit }: {
  role: PlayableRole; me: string; players: RoomPlayer[]; skipUsed: boolean; reviveUsed: boolean; busy: boolean;
  onSubmit: (action: NightActionType, targetId: string | null) => void;
}) {
  const [target, setTarget] = useState("");
  const prompt = PROMPTS[role];
  const targets = players.filter((player) => role === "angel"
    ? player.status === "dead"
    : player.status !== "dead" && (role === "soldier" || player.id !== me));

  return (
    <section className="game-action-section night-turn">
      <h3>É a sua vez</h3>
      {!prompt || targets.length === 0 || (role === "angel" && reviveUsed) ? (
        <>
          <p className="setup-hint">{role === "angel" ? (reviveUsed ? "Você já usou a sua ressurreição." : "Não há ninguém morto para reviver.") : MANUAL[role] ?? "Você não tem ação nesta noite."}</p>
          <button className="primary-button wide-button" type="button" disabled={busy} onClick={() => onSubmit("pass", null)}>Concluir</button>
        </>
      ) : (
        <>
          <label htmlFor="night-target">{prompt.text}</label>
          <select id="night-target" value={target} onChange={(event) => setTarget(event.target.value)}>
            <option value="">Escolha um jogador</option>
            {targets.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
          </select>
          <button className="primary-button wide-button" type="button" disabled={busy || !target} onClick={() => onSubmit(prompt.action, target)}>{prompt.button}</button>
          {!(role === "devil" && skipUsed) && (
            <button className="secondary-button wide-button" type="button" disabled={busy} onClick={() => onSubmit(role === "devil" ? "skip" : "pass", null)}>{prompt.skip}</button>
          )}
        </>
      )}
    </section>
  );
}
