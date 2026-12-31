import { ITEM_LABELS, ROLE_LABELS, type GameItem } from "../domain/game";
import type { PlayableRole } from "../domain/deck";
import { actsLast, sitsOutNight } from "../domain/night";
import type { Turn } from "../services/night";
import type { RoomPlayer } from "../services/rooms";

const ACTION_TEXT = { revive: "reviver", protect: "proteger", shoot: "atirar em", kill: "assassinar", skip: "não matar", swap: "trocar com", divine: "descobrir", pick: "ficar com", raise: "erguer", block: "bloquear", pass: "não agir" };

export default function NightMaster({ players, roles, turns, round, busy, onCall, onSkip }: {
  players: RoomPlayer[]; roles: Record<string, PlayableRole>; turns: Record<string, Turn>; round: number; busy: boolean;
  onCall: (acting: string[], companions?: string[]) => void;
  onSkip: (uid: string) => void;
}) {
  const active = players.filter((player) => player.status !== "dead" && !sitsOutNight(player, roles[player.id], round));
  const current = (uid: string) => (turns[uid]?.round === round ? turns[uid] : undefined);
  const others = active.filter((player) => !actsLast(roles[player.id]));
  const necromancers = active.filter((player) => roles[player.id] === "necromancer");
  const devils = active.filter((player) => roles[player.id] === "devil");
  const helpers = active.filter((player) => roles[player.id] === "worshipper");
  const devilReady = others.every((player) => ["sent", "done"].includes(current(player.id)?.state ?? ""));

  // O Esqueleto vem primeiro: o bloqueio precisa valer antes de uma troca do Coringa.
  const waitingSkeleton = others.some((player) => roles[player.id] === "skeleton" && !["sent", "done"].includes(current(player.id)?.state ?? ""));

  function control(player: RoomPlayer, onFirstCall: () => void, locked = false) {
    const turn = current(player.id);
    if (!turn) return <button type="button" className="call-button" disabled={busy || locked} onClick={onFirstCall}>Chamar</button>;
    if (turn.state === "open") return <button type="button" className="link-button" disabled={busy} onClick={() => onSkip(player.id)}>Aguardando · pular</button>;
    if (turn.state === "sent") {
      const target = turn.action === "divine" ? ROLE_LABELS[turn.targetId as PlayableRole]
        : turn.action === "pick" ? ITEM_LABELS[turn.targetId as GameItem]
        : players.find((item) => item.id === turn.targetId)?.name;
      return <span className="role-tag">✓ {turn.action && ACTION_TEXT[turn.action]} {target}</span>;
    }
    return <span className="role-tag">✓ Feito</span>;
  }

  return (
    <section className="game-action-section">
      <h3>Chamadas da noite</h3>
      <p className="setup-hint">Chame na ordem que quiser; Esqueleto primeiro; Diabo, Adorador e Necromante por último. Tudo vale só ao amanhecer, menos a troca do Coringa.</p>
      <ul className="player-list">
        {others.map((player) => (
          <li key={player.id}><span>{player.name} · {ROLE_LABELS[roles[player.id]]}</span>{control(player, () => onCall([player.id]), waitingSkeleton && roles[player.id] !== "skeleton")}</li>
        ))}
        {devils.map((player) => (
          <li key={player.id}>
            <span>{player.name} · Diabo{helpers.length > 0 && ` (com ${helpers.map((item) => item.name).join(", ")})`}</span>
            {control(player, () => onCall(devils.map((item) => item.id), helpers.map((item) => item.id)), !devilReady)}
          </li>
        ))}
        {necromancers.map((player) => (
          <li key={player.id}><span>{player.name} · Necromante</span>{control(player, () => onCall([player.id]), !devilReady)}</li>
        ))}
        {devils.length === 0 && helpers.map((player) => (
          <li key={player.id}><span>{player.name} · Adorador</span>{control(player, () => onCall([], [player.id]), !devilReady)}</li>
        ))}
      </ul>
    </section>
  );
}
