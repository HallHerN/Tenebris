import { useEffect, useState } from "react";

export const DEFAULT_MINUTES = 5;

export default function Countdown({ startedAt, minutes, label = "Tempo de discussão" }: { startedAt: number; minutes: number; label?: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const duration = minutes * 60 * 1000;
  const left = Math.max(0, Math.ceil(Math.min(duration, startedAt + duration - now) / 1000));
  return (
    <div className="countdown" role="timer">
      <span>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>
      <small>{left ? label : `${label} encerrado`}</small>
    </div>
  );
}
