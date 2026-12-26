import { useMemo, useState } from "react";
import { PLAYABLE_ROLES, type RoleCounts } from "../domain/deck";
import { ROLE_LABELS, type GameMode } from "../domain/game";
import { validateGameSetup } from "../domain/validateSetup";

export default function Setup({ playerCount, busy, onStart }: {
  playerCount: number;
  busy: boolean;
  onStart: (counts: RoleCounts, mode: GameMode) => void;
}) {
  const [counts, setCounts] = useState<RoleCounts>({});
  const [mode, setMode] = useState<GameMode>("guided");
  const effectivePlayerCount = playerCount + (mode === "ai" ? 1 : 0);
  const total = PLAYABLE_ROLES.reduce((sum, role) => sum + (counts[role] ?? 0), 0);
  const check = useMemo(() => validateGameSetup({
    playerCount: effectivePlayerCount,
    roles: PLAYABLE_ROLES.map((role) => ({ role, quantity: counts[role] ?? 0 })),
    enabledItems: [],
    jokerInfinite: false,
    mode,
  }), [effectivePlayerCount, counts, mode]);
  const change = (role: (typeof PLAYABLE_ROLES)[number], delta: number) =>
    setCounts((current) => ({ ...current, [role]: Math.max(0, (current[role] ?? 0) + delta) }));

  return (
    <section aria-label="Configuração da partida">
      <h2>MODO DE JOGO</h2>
      <div className="mode-switch" role="group" aria-label="Modo de jogo">
        <button type="button" className={mode === "guided" ? "selected" : ""} aria-pressed={mode === "guided"} onClick={() => setMode("guided")}>
          Mestre Guia
        </button>
        <button type="button" className={mode === "ai" ? "selected" : ""} aria-pressed={mode === "ai"} onClick={() => setMode("ai")}>
          Mestre IA
        </button>
      </div>
      <p className="setup-hint">
        {mode === "guided"
          ? "O Mestre conduz as fases e não recebe uma carta."
          : "O Mestre recebe uma carta e joga. O sistema conduz a sequência automática de turnos e fases."}
      </p>

      <h2>CARTAS DA PARTIDA</h2>
      <ul className="player-list">
        {PLAYABLE_ROLES.map((role) => (
          <li key={role}>
            <span>{ROLE_LABELS[role]}</span>
            <span className="stepper">
              <button type="button" aria-label={`Menos ${ROLE_LABELS[role]}`} disabled={busy} onClick={() => change(role, -1)}>−</button>
              <b>{counts[role] ?? 0}</b>
              <button type="button" aria-label={`Mais ${ROLE_LABELS[role]}`} disabled={busy} onClick={() => change(role, 1)}>+</button>
            </span>
          </li>
        ))}
      </ul>
      <p>{total} cartas para {effectivePlayerCount} participantes {mode === "ai" ? "(incluindo o Mestre)" : ""}</p>
      {!check.valid && total > 0 && <p className="feedback">{check.errors[0]}</p>}
      <button className="primary-button wide-button" type="button"
        disabled={busy || effectivePlayerCount === 0 || !check.valid}
        onClick={() => onStart(counts, mode)}>
        Sortear cartas e iniciar
      </button>
    </section>
  );
}
