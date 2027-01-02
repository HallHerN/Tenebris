import { useState, type FormEvent } from "react";
import type { User } from "firebase/auth";
import Room from "./Room";
import { askPermission } from "../services/push";
import { createRoom, joinRoom, normalizeCode, roomErrorMessage } from "../services/rooms";

const storageKey = (uid: string) => `tenebris:sala:${uid}`;

function readRoom(uid: string): string {
  try { return localStorage.getItem(storageKey(uid)) ?? ""; } catch { return ""; }
}

export default function Lobby({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [roomCode, setRoomCode] = useState(() => readRoom(user.uid));
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  // Guarda a sala para o jogador voltar a ela ao recarregar a página.
  function open(code: string) {
    setRoomCode(code);
    try {
      if (code) localStorage.setItem(storageKey(user.uid), code);
      else localStorage.removeItem(storageKey(user.uid));
    } catch { /* armazenamento indisponível */ }
  }

  async function run(action: () => Promise<void>) {
    setMessage("");
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setMessage(roomErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Precisa sair direto do toque; a entrada na sala não espera a resposta.
    void askPermission();
    run(async () => { await joinRoom(typed, user); open(typed); });
  }

  if (roomCode) {
    return <Room code={roomCode} user={user} onLeave={(reason) => { open(""); setMessage(reason ?? ""); }} />;
  }

  return (
    <div className="access-panel">
      <h2>VOCÊ ESTÁ CONECTADO</h2>
      <p className="account-email">{user.displayName ? `${user.displayName} · ${user.email}` : user.email}</p>
      <button className="primary-button wide-button" type="button" disabled={busy} onClick={() => { void askPermission(); run(async () => open(await createRoom(user))); }}>
        Criar sala (serei o admin)
      </button>
      <div className="auth-divider"><span>ou</span></div>
      <form onSubmit={handleJoin}>
        <label htmlFor="room-code">Código da sala</label>
        <input id="room-code" autoComplete="off" autoCapitalize="characters" value={typed} onChange={(event) => setTyped(normalizeCode(event.target.value))} required minLength={6} />
        <button className="primary-button wide-button" type="submit" disabled={busy}>Entrar na sala</button>
      </form>
      <button className="secondary-button wide-button" type="button" onClick={onLogout}>Sair da conta</button>
      {message && <p className="feedback" role="status">{message}</p>}
    </div>
  );
}
