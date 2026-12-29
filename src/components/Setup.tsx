import { useMemo, useState } from "react";
import { PLAYABLE_ROLES, type RoleCounts } from "../domain/deck";
import { GAME_ITEMS, ITEM_LABELS, ROLE_LABELS, type GameItem, type GameMode } from "../domain/game";
import { DEFAULT_MINUTES } from "./Countdown";
import { MASTER_URL } from "../services/aiMaster";
import type { LastSetup } from "../services/lastSetup";
import { validateGameSetup } from "../domain/validateSetup";

export default function Setup({ playerCount, busy, initial, onStart }: {
  playerCount: number;
  busy: boolean;
  initial?: LastSetup | null;
  onStart: (counts: RoleCounts, mode: GameMode, enabledItems: GameItem[], discussionMinutes: number) => void;
}) {
  const [counts, setCounts] = useState<RoleCounts>(initial?.counts ?? {});
  const [minutes, setMinutes] = useState(initial?.minutes ?? DEFAULT_MINUTES);
  const [mode, setMode] = useState<GameMode>(initial?.mode ?? "guided");
  const [enabledItems, setEnabledItems] = useState<GameItem[]>(() => initial?.enabledItems ?? GAME_ITEMS.filter((item) => item !== "handcuff_release"));
  const effectivePlayerCount = playerCount + (mode === "ai" ? 1 : 0);
  const total = PLAYABLE_ROLES.reduce((sum, role) => sum + (counts[role] ?? 0), 0);
  const check = useMemo(() => validateGameSetup({
    playerCount: effectivePlayerCount,
    roles: PLAYABLE_ROLES.map((role) => ({ role, quantity: counts[role] ?? 0 })),
    enabledItems,
    jokerInfinite: false,
    mode,
  }), [effectivePlayerCount, counts, enabledItems, mode]);
  const change = (role: (typeof PLAYABLE_ROLES)[number], delta: number) =>
    setCounts((current) => ({ ...current, [role]: Math.max(0, (current[role] ?? 0) + delta) }));
  const toggleItem = (item: GameItem) => setEnabledItems((current) =>
    current.includes(item) ? current.filter((value) => value !== item) : [...current, item]);

  return (
    <section aria-label="Configuração da partida">
      <h2>MODO DE JOGO</h2>
      <div className="mode-switch" role="group" aria-label="Modo de jogo">
        <button type="button" className={mode === "guided" ? "selected" : ""} aria-pressed={mode === "guided"} onClick={() => setMode("guided")}>Mestre Guia</button>
        <button type="button" className={mode === "ai" ? "selected" : ""} aria-pressed={mode === "ai"} disabled={!MASTER_URL} onClick={() => setMode("ai")}>{MASTER_URL ? "Mestre IA" : "Mestre IA (em breve)"}</button>
      </div>
      <p className="setup-hint">
        {mode === "guided"
          ? "O Mestre conduz as fases e não recebe uma carta."
          : "Você recebe uma carta e joga. O sistema sorteia, chama cada um à noite, controla o tempo e conta os votos."}
      </p>

      <h2>TEMPO DE DISCUSSÃO</h2>
      <p className="stepper stepper-center">
        <button type="button" aria-label="Menos um minuto" disabled={busy || minutes <= 1} onClick={() => setMinutes(minutes - 1)}>−</button>
        <b>{minutes} min</b>
        <button type="button" aria-label="Mais um minuto" disabled={busy || minutes >= 60} onClick={() => setMinutes(minutes + 1)}>+</button>
      </p>

      <h2>PERSONAGENS DA PARTIDA</h2>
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

      <h2>ITENS DISPONÍVEIS</h2>
      <p className="setup-hint">Selecione os itens que poderão aparecer nas compras durante a partida.</p>
      <ul className="player-list">
        {GAME_ITEMS.filter((item) => item !== "handcuff_release").map((item) => (
          <li key={item}>
            <label className="item-choice">
              <input type="checkbox" checked={enabledItems.includes(item)} disabled={busy} onChange={() => toggleItem(item)} />
              <span>{ITEM_LABELS[item]}</span>
            </label>
          </li>
        ))}
      </ul>
      {!check.valid && total > 0 && <p className="feedback">{check.errors[0]}</p>}
      <button className="primary-button wide-button" type="button"
        disabled={busy || effectivePlayerCount === 0 || !check.valid}
        onClick={() => onStart(counts, mode, enabledItems, minutes)}>
        Sortear cartas e iniciar
      </button>
    </section>
  );
}
