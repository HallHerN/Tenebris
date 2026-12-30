import { useMemo, useState } from "react";
import { PLAYABLE_ROLES, type RoleCounts } from "../domain/deck";
import { GAME_ITEMS, ITEM_LABELS, ROLE_LABELS, type GameItem, type GameMode } from "../domain/game";
import { DEFAULT_MINUTES } from "./Countdown";
import { MASTER_URL } from "../services/aiMaster";
import type { LastSetup } from "../services/lastSetup";
import type { Pile } from "../domain/itemCards";
import { validateGameSetup } from "../domain/validateSetup";

const ITEMS = GAME_ITEMS.filter((item) => item !== "handcuff_release");

export default function Setup({ playerCount, busy, initial, onStart }: {
  playerCount: number;
  busy: boolean;
  initial?: LastSetup | null;
  onStart: (counts: RoleCounts, mode: GameMode, enabledItems: GameItem[], discussionMinutes: number, itemCounts: Pile) => void;
}) {
  const [counts, setCounts] = useState<RoleCounts>(initial?.counts ?? {});
  const [minutes, setMinutes] = useState(initial?.minutes ?? DEFAULT_MINUTES);
  const [mode, setMode] = useState<GameMode>(initial?.mode ?? "guided");
  const [itemCounts, setItemCounts] = useState<Pile>(() => initial?.itemCounts
    ?? Object.fromEntries(ITEMS.map((item) => [item, initial && !initial.enabledItems.includes(item) ? 0 : 2])));
  const enabledItems = useMemo(() => ITEMS.filter((item) => (itemCounts[item] ?? 0) > 0), [itemCounts]);
  const totalItems = enabledItems.reduce((sum, item) => sum + itemCounts[item]!, 0);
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
  const changeItem = (item: GameItem, delta: number) =>
    setItemCounts((current) => ({ ...current, [item]: Math.min(20, Math.max(0, (current[item] ?? 0) + delta)) }));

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
      <p className="setup-hint">Quantas cartas de cada item vão para a pilha. Zero tira o item da partida.</p>
      <ul className="player-list">
        {ITEMS.map((item) => (
          <li key={item}>
            <span>{ITEM_LABELS[item]}</span>
            <span className="stepper">
              <button type="button" aria-label={`Menos ${ITEM_LABELS[item]}`} disabled={busy} onClick={() => changeItem(item, -1)}>−</button>
              <b>{itemCounts[item] ?? 0}</b>
              <button type="button" aria-label={`Mais ${ITEM_LABELS[item]}`} disabled={busy} onClick={() => changeItem(item, 1)}>+</button>
            </span>
          </li>
        ))}
      </ul>
      <p>{totalItems} cartas de item na pilha</p>
      {!check.valid && total > 0 && <p className="feedback">{check.errors[0]}</p>}
      <button className="primary-button wide-button" type="button"
        disabled={busy || effectivePlayerCount === 0 || !check.valid}
        onClick={() => onStart(counts, mode, enabledItems, minutes, itemCounts)}>
        Sortear cartas e iniciar
      </button>
    </section>
  );
}
