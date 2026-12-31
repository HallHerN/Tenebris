import { useState } from "react";
import type { PlayableRole } from "../domain/deck";
import { DIVINABLE } from "./UseItem";
import { ITEM_LABELS, type GameItem } from "../domain/game";
import { itemImage } from "../domain/itemCards";
import type { NightActionType } from "../domain/night";
import TargetPicker from "./TargetPicker";
import type { RoomPlayer } from "../services/rooms";

const PROMPTS: Partial<Record<PlayableRole, { text: string; action: NightActionType; button: string; skip: string }>> = {
  angel: { text: "Quem você quer trazer de volta? Só pode uma vez na partida.", action: "revive", button: "Reviver", skip: "Não usar" },
  soldier: { text: "Quem você quer proteger esta noite?", action: "protect", button: "Proteger", skip: "Não usar" },
  hunter: { text: "Quer atirar em alguém? O tiro vale ao amanhecer; se errar o Diabo, a vila vota em você.", action: "shoot", button: "Atirar", skip: "Não atirar" },
  joker: { text: "Com quem quer trocar de carta? A troca vale na hora.", action: "swap", button: "Trocar", skip: "Não trocar" },
  necromancer: { text: "Quem você vai erguer como Esqueleto? Só pode uma vez na partida.", action: "raise", button: "Erguer", skip: "Não usar" },
  skeleton: { text: "Quem você quer bloquear esta noite? Só pode uma vez na partida.", action: "block", button: "Bloquear", skip: "Não usar" },
  devil: { text: "Escolha quem assassinar.", action: "kill", button: "Assassinar", skip: "Não matar (só uma vez na partida)" },
};

export default function NightTurn({ role, me, players, skipUsed, reviveUsed, raiseUsed, blockUsed, options = [], busy, onSubmit }: {
  role: PlayableRole; me: string; players: RoomPlayer[]; skipUsed: boolean; reviveUsed: boolean; raiseUsed: boolean; blockUsed: boolean; busy: boolean; options?: GameItem[];
  onSubmit: (action: NightActionType, targetId: string | null) => void;
}) {
  const [target, setTarget] = useState("");
  const prompt = PROMPTS[role];
  const targets = players.filter((player) => role === "angel" || role === "necromancer"
    ? player.status === "dead" && !player.skeleton
    : player.status !== "dead" && (role === "soldier" || player.id !== me) && !(role === "joker" && player.skeleton));
  const spent = (role === "angel" && reviveUsed) || (role === "necromancer" && raiseUsed) || (role === "skeleton" && blockUsed);

  return (
    <section className="game-action-section night-turn">
      <h3>É a sua vez</h3>
      {role === "fortune_teller" ? (
        <>
          <TargetPicker label="Qual personagem você quer descobrir? A resposta chega ao amanhecer." players={DIVINABLE} value={target} onChange={setTarget} />
          <button className="primary-button wide-button" type="button" disabled={busy || !target} onClick={() => onSubmit("divine", target)}>Descobrir</button>
        </>
      ) : role === "hermit" && options.length > 0 ? (
        <>
          <p>Escolha uma das duas cartas. Ela substitui o item que você tiver.</p>
          <div className="pair">
            {options.map((item) => (
              <button key={item} type="button" className="target" aria-pressed={target === item} onClick={() => setTarget(item)}>
                <img src={itemImage(item)} alt="" />{ITEM_LABELS[item]}
              </button>
            ))}
          </div>
          <button className="primary-button wide-button" type="button" disabled={busy || !target} onClick={() => onSubmit("pick", target)}>Ficar com esta</button>
          <button className="secondary-button wide-button" type="button" disabled={busy} onClick={() => onSubmit("pass", null)}>Não pegar nenhuma</button>
        </>
      ) : !prompt || targets.length === 0 || spent ? (
        <>
          <p className="setup-hint">{spent ? "Você já usou a sua habilidade." : role === "angel" || role === "necromancer" ? "Não há ninguém morto para escolher." : "Você não tem ação nesta noite."}</p>
          <button className="primary-button wide-button" type="button" disabled={busy} onClick={() => onSubmit("pass", null)}>Concluir</button>
        </>
      ) : (
        <>
          <TargetPicker label={prompt.text} players={targets} value={target} onChange={setTarget} />
          <button className="primary-button wide-button" type="button" disabled={busy || !target} onClick={() => onSubmit(prompt.action, target)}>{prompt.button}</button>
          {!(role === "devil" && skipUsed) && (
            <button className="secondary-button wide-button" type="button" disabled={busy} onClick={() => onSubmit(role === "devil" ? "skip" : "pass", null)}>{prompt.skip}</button>
          )}
        </>
      )}
    </section>
  );
}
