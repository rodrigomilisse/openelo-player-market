import { Coin } from './Coin';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { search } from '../lib/data';
import { int } from '../lib/format';
import { href, type Route } from '../lib/router';
import { reset, useWallet } from '../lib/store';
import { useSession } from '../lib/auth';
import { Live } from './Live';
import { useToast } from './ui';

const Icon = {
  week: <path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />,
  rank: <path d="M3 3v18h18M7 16v-5M12 16V8M17 16v-8" />,
  wallet: <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v3M3 5v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3M18 12h3v4h-3a2 2 0 0 1 0-4z" />,
  lab: <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={3} />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />,
};
export const Svg = ({ d }: { d: ReactNode }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;

const PRIMARY: [string, string, keyof typeof Icon, string[]][] = [
  [href.week, 'This week', 'week', ['week']],
  [href.rankings, 'Rankings', 'rank', ['rankings', 'watching', 'leagues']],
  [href.portfolio, 'Portfolio', 'wallet', ['portfolio']],
  [href.lab, 'Lab', 'lab', ['lab', 'dividends']],
];
const MORE: [string, string][] = [[href.account, 'Account'], [href.about, 'How it works and about']];

function MoreMenu({ onClose, inSheet = false }: { onClose: () => void; inSheet?: boolean }) {
  const ref = useRef<HTMLDivElement>(null); const toast = useToast();
  useEffect(() => { ref.current?.querySelector<HTMLElement>('a,button')?.focus(); const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); const c = (e: MouseEvent) => { const t = e.target as Element; if (!ref.current?.contains(t) && !t.closest?.('[data-more-toggle]')) onClose(); }; addEventListener('keydown', k); if (!inSheet) setTimeout(() => addEventListener('click', c)); return () => { removeEventListener('keydown', k); removeEventListener('click', c); }; }, [onClose, inSheet]);
  return (
    <div ref={ref} className={inSheet ? 'menu-list' : 'menu'} role="menu">
      {MORE.map(([h, l]) => <a key={h} href={h} role="menuitem" onClick={onClose}>{l}</a>)}
      <a href={href.about} role="menuitem" onClick={() => { onClose(); setTimeout(() => document.getElementById('terms')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 200); }}>Terms and privacy</a>
      <hr />
      <button type="button" role="menuitem" onClick={() => { reset().then(() => toast('Play credits reset to 10,000.00. Holdings and orders cleared.')); onClose(); }}>Reset play credits</button>
    </div>
  );
}

export function TopBar({ route, onSearch }: { route: Route; onSearch: () => void }) {
  const w = useWallet(); const session = useSession(); const [more, setMore] = useState(false);
  return (
    <header className="top">
      <div className="in">
        <a href={href.week} className="mark"><Coin size={24} />OpenElo</a>
        <nav className="nav" aria-label="Main">
          {PRIMARY.map(([h, l, , pages]) => <a key={h} href={h} aria-current={pages.includes(route.page) ? 'page' : undefined}>{l}</a>)}
        </nav>
        <span className="spacer" />
        <button type="button" className="searchbtn" onClick={onSearch}><Svg d={Icon.search} />Search players and clubs<kbd>{'⌘'}K</kbd></button>
        <button type="button" className="iconbtn hide-desk" aria-label="Search players and clubs" onClick={onSearch}><Svg d={Icon.search} /></button>
        <span className="bal"><Coin size={16} />Play credits <b><Live value={w.cents / 100} /></b></span>
        <a className="acct-link" href={href.account} aria-current={route.page === 'account' ? 'page' : undefined} title={session ? `Signed in as ${session.email}` : 'Sign in or create an account'}>{session ? session.email.split('@')[0] : 'Sign in'}</a>
        <span className="more-wrap rel"><button type="button" className="iconbtn" data-more-toggle aria-label="Menu" aria-expanded={more} aria-haspopup="menu" onClick={() => setMore((v) => !v)}><Svg d={Icon.menu} /></button>{more && <MoreMenu onClose={() => setMore(false)} />}</span>
      </div>
    </header>
  );
}

export function PhoneTabs({ route }: { route: Route }) {
  return (
    <nav className="tabs" aria-label="Main">
      {PRIMARY.map(([h, l, i, pages]) => <a key={h} href={h} aria-current={pages.includes(route.page) ? 'page' : undefined}><Svg d={Icon[i]} />{l}</a>)}
    </nav>
  );
}

/* Search history: the last players and clubs opened from search, newest first, kept in this browser. */
const RECENT_KEY = 'openelo-search-recent';
const readRecent = (): any[] => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').slice(0, 8); } catch { return []; } };
const saveRecent = (h: any) => { try { const keep = { kind: h.kind, id: h.id, name: h.name, detail: h.detail, rating: h.rating }; localStorage.setItem(RECENT_KEY, JSON.stringify([keep, ...readRecent().filter((x) => !(x.kind === h.kind && x.id === h.id))].slice(0, 8))); } catch { /* storage blocked */ } };
const clearRecent = () => { try { localStorage.removeItem(RECENT_KEY); } catch { /* storage blocked */ } };

export function Palette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState(''); const [sel, setSel] = useState(0); const input = useRef<HTMLInputElement>(null);
  const [hits, setHits] = useState<any[]>([]);
  const [recent, setRecent] = useState<any[]>(readRecent);
  const showRecent = !q.trim() && recent.length > 0;
  useEffect(() => { if (showRecent) { setHits(recent); return; } let live = true; search(q.trim() || 'a', 8).then((h) => { if (live) setHits(h); }).catch(() => { if (live) setHits([]); }); return () => { live = false; }; }, [q, showRecent, recent]);
  useEffect(() => { if (open) { setQ(''); setSel(0); setRecent(readRecent()); setTimeout(() => input.current?.focus()); } }, [open]);
  useEffect(() => setSel(0), [q]);
  const go = (h: any) => { saveRecent(h); location.hash = h.kind === 'player' ? href.player(h.id) : href.club(h.id); onClose(); };
  if (!open) return null;
  return (
    <div className="palette">
      <div className="scrim" onClick={onClose} />
      <div className="box" role="dialog" aria-modal="true" aria-label="Search" onKeyDown={(e) => {
        if (e.key === 'Escape') onClose(); else if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); } else if (e.key === 'Enter' && hits[sel]) go(hits[sel]); }}>
        <label htmlFor="pq" className="sr">Player or club name</label>
        <input id="pq" ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search players and clubs…" autoComplete="off" role="combobox" aria-expanded="true" aria-controls="plist" aria-activedescendant={hits[sel] ? `h-${hits[sel].id}` : undefined} />
        {showRecent && <div className="recent-head"><span className="tiny faint">Recent searches</span><button type="button" className="link tiny" onClick={() => { clearRecent(); setRecent([]); }}>Clear</button></div>}
        <ul id="plist" role="listbox" style={{ padding: '6px 0', maxHeight: 360, overflowY: 'auto' }}>
          {hits.length === 0 && <li className="muted">No player or club matches “{q}”. Try part of a name.</li>}
          {hits.map((h: any, i: number) => (
            <li key={h.kind + h.id} id={`h-${h.id}`} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => go(h)}>
              <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block' }}>{h.name}</span><span className="tiny faint">{h.kind === 'club' ? 'Club, ' : ''}{h.detail}</span></span>
              <span className="rating small">{int(h.rating)}</span>
            </li>))}
        </ul>
      </div>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="about"><b className="mark" style={{ color: 'var(--ink)' }}>OpenElo</b><p>Open player ratings from match results and minutes played. These are research ratings, not published ones, and trading uses play credits with no value.</p><nav aria-label="About"><a className="link" href={href.about}>How it works</a><a className="link" href={href.about}>Terms and privacy</a></nav></div>
    </footer>
  );
}
