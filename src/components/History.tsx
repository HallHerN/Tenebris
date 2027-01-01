import { useEffect, useState } from "react";
import { watchLog, type LogEntry } from "../services/night";

export default function History({ code }: { code: string }) {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  useEffect(() => watchLog(code, setEntries, () => setEntries([])), [code]);
  const rounds = [...new Set(entries.map((entry) => entry.round))];
  return (
    <details className="history">
      <summary>Histórico da partida</summary>
      {entries.length === 0 && <p className="setup-hint">Nada registrado ainda.</p>}
      {rounds.map((round) => (
        <section key={round}>
          <h4>Rodada {round}</h4>
          <ul>
            {entries.filter((entry) => entry.round === round).flatMap((entry) => entry.lines.map((line, index) => <li key={`${entry.id}-${index}`}>{line}</li>))}
          </ul>
        </section>
      ))}
    </details>
  );
}
