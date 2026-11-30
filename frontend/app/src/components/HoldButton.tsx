import { useEffect, useRef, useState, type ReactNode } from 'react';

/* Press and hold to confirm a trade: the fill is a progress bar (linear), release cancels. */
export function HoldButton({ children, onConfirm, disabled, ms = 900 }: { children: ReactNode; onConfirm: () => void; disabled?: boolean; ms?: number }) {
  const [progress, setProgress] = useState(0);
  const raf = useRef(0);
  const start = useRef(0);
  const holding = useRef(false);

  const stop = () => { holding.current = false; cancelAnimationFrame(raf.current); setProgress(0); };
  const begin = () => {
    if (disabled || holding.current) return;
    holding.current = true; start.current = performance.now();
    const tick = (t: number) => {
      if (!holding.current) return;
      const p = Math.min(1, (t - start.current) / ms);
      setProgress(p);
      if (p >= 1) { holding.current = false; setProgress(0); onConfirm(); return; }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  return (
    <button type="button" disabled={disabled}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); begin(); }} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
      onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); begin(); } }}
      onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') stop(); }}
      onContextMenu={(e) => e.preventDefault()}
      aria-describedby="hold-help"
      className="press relative w-full select-none overflow-hidden rounded-lg bg-primary px-4 py-3.5 text-[15px] font-semibold text-on-primary disabled:cursor-not-allowed disabled:opacity-40 touch-none">
      <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-up/35" style={{ width: `${progress * 100}%` }} />
      <span className="relative">{children}</span>
      <span id="hold-help" className="sr-only">Press and hold for about a second to confirm.</span>
    </button>
  );
}
