import { useEffect, useRef, type ReactNode } from "react";

/** Carta com frente e verso que vira em 3D: levanta da mesa, gira e assenta. */
export default function FlipCard({ open, front, back, frontAlt, backAlt, children }: {
  open: boolean; front?: string; back: string; frontAlt: string; backAlt: string; children?: ReactNode;
}) {
  const inner = useRef<HTMLSpanElement>(null);
  const before = useRef(open);

  useEffect(() => {
    if (before.current === open) return;
    before.current = open;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const [from, to] = open ? [0, 180] : [180, 0];
    inner.current?.animate?.([
      { transform: `translateZ(0) rotateX(0deg) rotateY(${from}deg)` },
      { transform: "translateZ(90px) rotateX(14deg) rotateY(90deg)", offset: 0.45 },
      { transform: `translateZ(24px) rotateX(-5deg) rotateY(${to + (open ? 8 : -8)}deg)`, offset: 0.8 },
      { transform: `translateZ(0) rotateX(0deg) rotateY(${to}deg)` },
    ], { duration: 850, easing: "cubic-bezier(.35,.1,.25,1)" });
  }, [open]);

  return (
    <span className={open ? "flip is-open" : "flip"}>
      <span className="flip-inner" ref={inner}>
        <span className="flip-face flip-back" aria-hidden={open}><img src={back} alt={open ? "" : backAlt} /></span>
        <span className="flip-face flip-front" aria-hidden={!open}><img src={front ?? back} alt={open ? frontAlt : ""} />{children}</span>
      </span>
    </span>
  );
}
