import { useState } from "react";
import { PLAYABLE_ROLES, type RoleCounts } from "../domain/deck";
import { ROLE_LABELS } from "../domain/game";
import { validateGameSetup } from "../domain/validateSetup";

export default function Setup({ playerCount, busy, onStart }: { playerCount: number; busy: boolean; onStart: (counts: RoleCounts) => void }) {
  const [counts, setCounts] = useState<RoleCounts>({});
  const check = validateGameSetup({
    playerCount,
    roles: PLAYABLE_ROLES.map((role) => ({ role, quantity: counts[role] ?? 0 })),
    enabledItems: [],
    jokerInfinite: false,
  });
  const total = PLAYABLE_ROLES.reduce((sum, role) => sum + (counts[role] ?? 0), 0);
  const change = (role: (typeof PLAYABLE_ROLES)[number], delta: number) =>
    setCounts((current) => ({ ...current, [role]: Math.max(0, (current[role] ?? 0) + delta) }));

  return (
    <section aria-label="Cartas da partida">
      <h2>CARTAS DA PARTIDA</h2>
      <ul className="player-list">
        {PLAYABLE_ROLES.map((role) => (
          <li key={role}>
            <span>{ROLE_LABELS[role]}</span>
            <span className="stepper">
              <button type="button" aria-label={`Menos ${ROLE_LABELS[role]}`} onClick={() => change(role, -1)}>−</button>
              <b>{counts[role] ?? 0}</b>
              <button type="button" aria-label={`Mais ${ROLE_LABELS[role]}`} onClick={() => change(role, 1)}>+</button>
            </span>
          </li>
        ))}
      </ul>
      <p>{total} cartas para {playerCount} jogadores</p>
      <button className="primary-button wide-button" type="button" disabled={busy || playerCount === 0 || !check.valid} onClick={() => onStart(counts)}>
        Sortear cartas e iniciar
      </button>
    </section>
  );
}
