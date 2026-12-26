import { useEffect, useState } from "react";

export const DISCUSSION_MS = 5 * 60 * 1000;

export default function Countdown({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((Math.min(DISCUSSION_MS, startedAt + DISCUSSION_MS - now)) / 1000));
  return (
    <div className="countdown" role="timer">
      <span>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>
      <small>{left ? "Tempo de discussão" : "Tempo de discussão encerrado"}</small>
    </div>
  );
}
