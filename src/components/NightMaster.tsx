import { ROLE_LABELS } from "../domain/game";
import type { PlayableRole } from "../domain/deck";
import { isVillain } from "../domain/night";
import type { Turn } from "../services/night";
import type { RoomPlayer } from "../services/rooms";

const ACTION_TEXT = { revive: "reviver", protect: "proteger", shoot: "atirar em", kill: "assassinar", skip: "não matar", pass: "não agir" };

export default function NightMaster({ players, roles, turns, round, busy, onCall, onApply, onSkip }: {
  players: RoomPlayer[]; roles: Record<string, PlayableRole>; turns: Record<string, Turn>; round: number; busy: boolean;
  onCall: (acting: string[], companions?: string[]) => void;
  onApply: (uid: string) => void;
  onSkip: (uid: string) => void;
}) {
  const active = players.filter((player) => player.status !== "dead" && !player.handcuffed);
  const current = (uid: string) => (turns[uid]?.round === round ? turns[uid] : undefined);
  const others = active.filter((player) => !isVillain(roles[player.id]));
  const devils = active.filter((player) => roles[player.id] === "devil");
  const helpers = active.filter((player) => roles[player.id] === "worshipper");
  const devilReady = others.every((player) => current(player.id)?.state === "done");

  function control(player: RoomPlayer, onFirstCall: () => void, locked = false) {
    const turn = current(player.id);
    if (!turn) return <button type="button" className="call-button" disabled={busy || locked} onClick={onFirstCall}>Chamar</button>;
    if (turn.state === "open") return <button type="button" className="link-button" disabled={busy} onClick={() => onSkip(player.id)}>Aguardando · pular</button>;
    if (turn.state === "sent") {
      const target = players.find((item) => item.id === turn.targetId)?.name;
      return <button type="button" className="call-button" disabled={busy} onClick={() => onApply(player.id)}>Aplicar: {turn.action && ACTION_TEXT[turn.action]} {target}</button>;
    }
    return <span className="role-tag">✓ Feito</span>;
  }

  return (
    <section className="game-action-section">
      <h3>Chamadas da noite</h3>
      <p className="setup-hint">Chame na ordem que quiser. O Diabo e o Adorador ficam por último.</p>
      <ul className="player-list">
        {others.map((player) => (
          <li key={player.id}><span>{player.name} · {ROLE_LABELS[roles[player.id]]}</span>{control(player, () => onCall([player.id]))}</li>
        ))}
        {devils.map((player) => (
          <li key={player.id}>
            <span>{player.name} · Diabo{helpers.length > 0 && ` (com ${helpers.map((item) => item.name).join(", ")})`}</span>
            {control(player, () => onCall(devils.map((item) => item.id), helpers.map((item) => item.id)), !devilReady)}
          </li>
        ))}
      </ul>
    </section>
  );
}
