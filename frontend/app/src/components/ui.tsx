import { crestUrl } from '../lib/crests';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';

export function Segmented<T extends string>({ label, value, options, onChange, full }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; full?: boolean }) {
  const id = useId(); const reduce = useReducedMotion();
  return (
    <div role="radiogroup" aria-label={label} className={`seg ${full ? 'full' : ''}`}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)} className="press">
          {o.value === value && <motion.span layoutId={`s${id}`} className="seg-pill" transition={reduce ? { duration: 0 } : { type: 'spring', duration: 0.3, bounce: 0.12 }} />}
          <span className="rel">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/* Press and hold to confirm money moving: a linear fill, release cancels. Keyboard: hold Space or Enter. */
export function HoldButton({ children, onConfirm, disabled }: { children: ReactNode; onConfirm: () => void; disabled?: boolean }) {
  const [p, setP] = useState(0); const raf = useRef(0); const t0 = useRef(0); const on = useRef(false);
  const stop = () => { on.current = false; cancelAnimationFrame(raf.current); setP(0); };
  const go = () => { if (disabled || on.current) return; on.current = true; t0.current = performance.now();
    const tick = (t: number) => { if (!on.current) return; const v = Math.min(1, (t - t0.current) / 900); setP(v); if (v >= 1) { on.current = false; setP(0); onConfirm(); return; } raf.current = requestAnimationFrame(tick); };
    raf.current = requestAnimationFrame(tick); };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return (
    <button type="button" className="hold press" disabled={disabled} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); go(); }} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
      onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); go(); } }} onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') stop(); }} onContextMenu={(e) => e.preventDefault()}>
      <i aria-hidden="true" style={{ width: `${p * 100}%` }} /><span className="rel">{children}</span><span className="sr">Press and hold for about a second to confirm.</span>
    </button>
  );
}

const ToastCtx = createContext<(t: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function Toasts({ children }: { children: ReactNode }) {
  const [list, setList] = useState<{ id: number; t: string }[]>([]); const n = useRef(0);
  const push = useCallback((t: string) => { const id = ++n.current; setList((l) => [...l.slice(-2), { id, t }]); setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 4200); }, []);
  return (
    <ToastCtx.Provider value={push}>{children}
      <div className="toasts" aria-live="polite"><AnimatePresence initial={false}>{list.map((x) => (
        <motion.p key={x.id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.35, ease: 'easeOut' }}>{x.t}</motion.p>))}</AnimatePresence></div>
    </ToastCtx.Provider>
  );
}

/* Bottom sheet on phones, side panel on desktop. Esc and the scrim close it. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const reduce = useReducedMotion(); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; const prev = document.activeElement as HTMLElement | null; setTimeout(() => ref.current?.focus(), 0); const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => { removeEventListener('keydown', k); prev?.focus(); }; }, [open, onClose]);
  return (
    <AnimatePresence>{open && (
      <div className="sheet-wrap">
        <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
        <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="sheet"
          initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={reduce ? { duration: 0 } : { duration: 0.45, ease: [0.32, 0.72, 0, 1] }}
          drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.05, bottom: 0.6 }} onDragEnd={(_, i) => { if (i.offset.y > 120 || i.velocity.y > 500) onClose(); }}>
          <div className="grab" aria-hidden="true" /><div className="sheet-head"><h2>{title}</h2><button type="button" className="link" onClick={onClose}>Close</button></div>{children}
        </motion.div>
      </div>)}</AnimatePresence>
  );
}

export const Change = ({ v, fmt, suffix = '' }: { v: number; fmt: (n: number) => string; suffix?: string }) => (
  <span className={v > 0 ? 'up' : v < 0 ? 'down' : 'muted'}>{v > 0 ? '↑ ' : v < 0 ? '↓ ' : ''}{fmt(v)}{suffix}</span>
);
export const Spark = ({ values, w = 72, h = 22 }: { values: number[]; w?: number; h?: number }) => {
  const lo = Math.min(...values), hi = Math.max(...values), up = values[values.length - 1] >= values[0];
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * w).toFixed(1)} ${(h - 2 - ((v - lo) / (hi - lo || 1)) * (h - 4)).toFixed(1)}`).join('');
  return <svg width={w} height={h} aria-hidden="true" className="spark"><path d={d} fill="none" stroke={up ? 'var(--up)' : 'var(--down)'} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" /></svg>;
};

/* A crest for a club, league or national team. Uses the data's `crest` image when there is one, otherwise a tinted
   monogram, so every name has the same shape in the layout. Decorative: the name is always written next to it. */
/* Leagues and nations have no crest files yet: image only, never initials. */
export function Badge({ name, url }: { name?: string; url?: string }) { return url || crestUrl(name) ? <Crest name={name} url={url} /> : null; }
export function Crest({ name, url }: { name?: string; url?: string }) {
  url = url || crestUrl(name);
  if (url) return <img className="crest" src={url} alt="" width={18} height={18} loading="lazy" />;
  const words = String(name ?? '?').replace(/^(FC|CD|SD|UD|CF|SC|Real|Atlético|Deportivo|Racing)\s+/i, '').split(/\s+/).filter(Boolean);
  const mono = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
  return <span className="crest mono" aria-hidden="true">{mono.toUpperCase()}</span>;
}
