import { useState } from "react";
import TargetPicker from "./TargetPicker";
import { canTarget, type UseKind } from "../domain/items";
import { canDivine } from "../domain/night";
import { PLAYABLE_ROLES } from "../domain/deck";
import { ROLE_LABELS } from "../domain/game";
import type { RoomPlayer } from "../services/rooms";

const TEXT: Record<Exclude<UseKind, "release" | "transfer" | "king" | "coin_bag" | "buy">, { ask: string; button: string }> = {
  scythe: { ask: "Quem a Foice vai matar?", button: "Usar a Foice" },
  harp: { ask: "Quem você quer reviver?", button: "Tocar a Harpa" },
  handcuffs: { ask: "Quem você quer algemar?", button: "Algemar" },
  key: { ask: "Em quem usar a Chave? Ela solta um algemado ou rouba o item.", button: "Usar a Chave" },
  censer: { ask: "Qual personagem você quer descobrir?", button: "Usar o Incensário" },
  shield: { ask: "Quem você quer proteger nesta noite?", button: "Proteger" },
  spirit_board: { ask: "Que morto você quer chamar? Ele só responde com sim, não ou frases curtas.", button: "Usar o Tabuleiro" },
  scales: { ask: "Quem vai ter de trocar de item?", button: "Usar a Balança" },
};

export const DIVINABLE = PLAYABLE_ROLES.filter(canDivine).map((role) => ({ id: role, name: ROLE_LABELS[role] }));

export default function UseItem({ item, me, players, busy, onUse }: {
  item: Exclude<UseKind, "release" | "transfer" | "king" | "buy">; me: RoomPlayer; players: RoomPlayer[]; busy: boolean;
  onUse: (targetId: string) => void;
}) {
  const [target, setTarget] = useState("");
  if (item === "coin_bag") return (
    <button className="primary-button wide-button" type="button" disabled={busy || me.handcuffed} onClick={() => onUse(me.id)}>Abrir o Saco de Moedas</button>
  );
  const targets = item === "censer" ? (me.handcuffed ? [] : DIVINABLE) : players.filter((player) => canTarget(item, me, { id: player.id, status: player.status ?? "alive", handcuffed: player.handcuffed === true })
    && (!me.handcuffed || player.id === me.id));
  if (!targets.length) return <p className="setup-hint">Ninguém pode ser alvo deste item agora.</p>;
  return (
    <section className="game-action-section">
      <TargetPicker label={TEXT[item].ask} players={targets} value={target} onChange={setTarget} />
      <button className="primary-button wide-button" type="button" disabled={busy || !targets.some((player) => player.id === target)}
        onClick={() => { onUse(target); setTarget(""); }}>{TEXT[item].button}</button>
    </section>
  );
}
