import { useEffect, useRef } from "react";
import { buzz, playSound } from "../services/feedback";

/** Toca e vibra nas mudanças da partida; abrir ou recarregar a página não dispara nada. */
export function useGameFeedback({ phase, winner, myTurnOpen, discussionEndsAt }: {
  phase?: string; winner?: string | null; myTurnOpen: boolean; discussionEndsAt: number | null;
}) {
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (!phase) return;
    const moment = phase === "finished" ? `finished:${winner ?? ""}` : phase === "night" ? "noite" : phase === "lobby" ? "lobby" : "dia";
    const before = previous.current;
    previous.current = moment;
    if (before === null || before === moment) return;
    if (moment === "noite" || moment === "dia") playSound(moment);
    else if (moment === "finished:heroes") playSound("vila");
    else if (moment === "finished:villains") playSound("diabo");
  }, [phase, winner]);

  useEffect(() => { if (myTurnOpen) buzz([600, 150, 600, 150, 900]); }, [myTurnOpen]);

  useEffect(() => {
    if (!discussionEndsAt) return;
    const remaining = discussionEndsAt - Date.now();
    if (remaining <= 0) return;
    let done = false;
    const ring = () => { done = true; buzz([1000, 200, 1000, 200, 1000, 200, 1500]); };
    const timer = window.setTimeout(ring, remaining);
    return () => {
      window.clearTimeout(timer);
      // O Mestre IA pode abrir a votação um instante antes do relógio deste aparelho.
      if (!done && Date.now() >= discussionEndsAt - 3000) ring();
    };
  }, [discussionEndsAt]);
}
