import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { ROLE_LABELS, type GamePhase } from "../domain/game";
import { dealRoles, type PlayableRole, type RoleCounts } from "../domain/deck";
import Setup from "./Setup";
import MyCard from "./MyCard";
import {
  removePlayer, roomErrorMessage, setPhase, startGame, watchAllRoles, watchMyRole, watchPlayers, watchRoom,
  type RoomInfo, type RoomPlayer,
} from "../services/rooms";

const PHASE_LABELS: Record<GamePhase, string> = {
  lobby: "Sala de espera",
  day: "Dia",
  judgment: "Julgamento",
  night: "Noite",
  finished: "Partida encerrada",
};

// Ciclo controlado pelo admin: (sorteio) → dia → julgamento → noite → próximo dia.
const NEXT: Partial<Record<GamePhase, { phase: GamePhase; label: string; newRound?: boolean }>> = {
  day: { phase: "judgment", label: "Abrir julgamento" },
  judgment: { phase: "night", label: "Anoitecer" },
  night: { phase: "day", label: "Amanhecer (nova rodada)", newRound: true },
};

export default function Room({ code, user, onLeave }: { code: string; user: User; onLeave: (message?: string) => void }) {
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [players, setPlayers] = useState<RoomPlayer[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [roles, setRoles] = useState<Record<string, PlayableRole>>({});

  useEffect(() => {
    const fail = (reason: unknown) => setError(roomErrorMessage(reason));
    const stopRoom = watchRoom(code, (data) => (data ? setRoom(data) : onLeave("Esta sala não existe mais.")), fail);
    const stopPlayers = watchPlayers(code, setPlayers, fail);
    return () => { stopRoom(); stopPlayers(); };
  }, [code]);

  const isAdmin = room?.masterId === user.uid;
  const removed = Boolean(room && players && !isAdmin && !players.some((player) => player.id === user.uid));

  useEffect(() => {
    if (removed) onLeave("Você não está mais nesta sala.");
  }, [removed]);

  const started = Boolean(room && room.phase !== "lobby");

  useEffect(() => {
    if (!room || !started) return;
    const fail = (reason: unknown) => setError(roomErrorMessage(reason));
    if (isAdmin) return watchAllRoles(code, setRoles, fail);
    return watchMyRole(code, user.uid, (role) => setRoles(role ? { [user.uid]: role } : {}), fail);
  }, [code, started, isAdmin]);

  async function run(action: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (reason) {
      setError(roomErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  if (!room || !players) {
    return (
      <div className="access-panel">
        <p role="status">{error || "Carregando a sala..."}</p>
        <button className="secondary-button wide-button" type="button" onClick={() => onLeave()}>Voltar</button>
      </div>
    );
  }

  const next = NEXT[room.phase];

  return (
    <div className="access-panel">
      <h2>SALA</h2>
      <p className="room-code">{code}</p>
      <p>{PHASE_LABELS[room.phase]}{room.round > 0 && ` · Rodada ${room.round}`}</p>
      <p>Admin: {room.masterName}{isAdmin && " (você)"}</p>

      {!isAdmin && roles[user.uid] && <MyCard role={roles[user.uid]} />}

      <ul className="player-list" aria-label="Jogadores">
        {players.map((player) => (
          <li key={player.id}>
            <span>{player.name}{player.id === user.uid && " (você)"}</span>
            {isAdmin && roles[player.id] && <span className="role-tag">{ROLE_LABELS[roles[player.id]]}</span>}
            {isAdmin && room.phase === "lobby" && (
              <button type="button" className="link-button" disabled={busy} onClick={() => run(() => removePlayer(code, player.id))}>Remover</button>
            )}
          </li>
        ))}
        {players.length === 0 && <li>Aguardando jogadores...</li>}
      </ul>

      {isAdmin && room.phase === "lobby" && (
        <Setup playerCount={players.length} busy={busy}
          onStart={(counts: RoleCounts) => run(() => startGame(code, dealRoles(players.map((player) => player.id), counts)))} />
      )}
      {isAdmin && next && (
        <button className="primary-button wide-button" type="button" disabled={busy || players.length === 0}
          onClick={() => run(() => setPhase(code, next.phase, room.round + (next.newRound ? 1 : 0)))}>
          {next.label}
        </button>
      )}
      {isAdmin && room.phase !== "lobby" && room.phase !== "finished" && (
        <button className="secondary-button wide-button" type="button" disabled={busy}
          onClick={() => { if (window.confirm("Encerrar a partida?")) run(() => setPhase(code, "finished", room.round)); }}>
          Encerrar partida
        </button>
      )}
      <button className="secondary-button wide-button" type="button" disabled={busy}
        onClick={() => (isAdmin || room.phase !== "lobby" ? onLeave() : run(async () => { await removePlayer(code, user.uid); onLeave(); }))}>
        Sair da sala
      </button>
      {error && <p className="feedback" role="alert">{error}</p>}
    </div>
  );
}
