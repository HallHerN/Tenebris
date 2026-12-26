import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { RoomInfo } from "../services/rooms";

export default function ActionEffect({
  action, onComplete,
}: {
  action: NonNullable<RoomInfo["lastAction"]> | null;
  onComplete: () => void;
}) {
  useEffect(() => {
    if (!action) return;
    const timeout = window.setTimeout(onComplete, 3200);
    return () => window.clearTimeout(timeout);
  }, [action?.actionId, onComplete]);

  if (!action) return null;
  return createPortal(
    <div className="action-effect-backdrop" role="status" aria-live="assertive">
      <div className="action-effect-card">
        <span className="action-effect-kicker">Tenebris · destino selado</span>
        <span className="action-effect-symbol" aria-hidden="true">†</span>
        <h2>MORTE</h2>
        <p>{action.targetName} foi declarado(a) morto(a).</p>
      </div>
    </div>,
    document.body,
  );
}
