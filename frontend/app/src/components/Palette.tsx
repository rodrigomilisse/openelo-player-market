import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { search } from '../lib/data';
import { int } from '../lib/format';

/* Search as a command palette: type, move with the arrow keys, Enter opens the player. */
export function Palette({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const hits = q.trim() ? search(q.trim()) : search('a').slice(0, 6);
  useEffect(() => { if (open) { setQ(''); setSel(0); setTimeout(() => input.current?.focus(), 0); } }, [open]);
  useEffect(() => setSel(0), [q]);
  const choose = (id: string) => { onPick(id); onClose(); };
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-40 flex items-start justify-center px-4 pt-[12vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          <div className="absolute inset-0 bg-[var(--scrim)]" onClick={onClose} aria-hidden="true" />
          <motion.div role="dialog" aria-modal="true" aria-label="Search players" className="relative w-full max-w-lg overflow-hidden rounded-xl border border-hairline-strong bg-surface-2 shadow-[var(--shadow)]"
            initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              else if (e.key === 'Enter' && hits[sel]) choose(hits[sel].id);
            }}>
            <label htmlFor="palette-q" className="sr-only">Player name</label>
            <input id="palette-q" ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search players by name" autoComplete="off"
              role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={hits[sel] ? `hit-${hits[sel].id}` : undefined}
              className="w-full border-b border-hairline bg-transparent px-5 py-4 text-base text-ink outline-none placeholder:text-faint" />
            <ul id="palette-list" role="listbox" className="m-0 max-h-80 list-none overflow-y-auto p-2">
              {hits.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">No player matches &ldquo;{q}&rdquo;. Try part of a first or last name.</li>}
              {hits.map((h, i) => (
                <li key={h.id} id={`hit-${h.id}`} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => choose(h.id)}
                  className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 ${i === sel ? 'bg-surface-3' : ''}`}>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{h.name}</span><span className="block text-[13px] text-faint">{h.detail}</span></span>
                  <span className="text-sm font-medium text-rating">{int(h.rating)}</span>
                </li>
              ))}
            </ul>
            <p className="m-0 border-t border-hairline px-5 py-2.5 text-xs text-faint">Enter to open, Esc to close. Players only in this preview.</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
