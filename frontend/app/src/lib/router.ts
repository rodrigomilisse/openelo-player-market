// Routes live in a plain #name (letters, digits, hyphens) so links survive inside a claude.ai artifact:
// #week, #rankings, #watching, #portfolio, #dividends (Portfolio, at its dividends section), #about, #player-<id>, #club-<id>, #compare-<a>--<b>.
import { useEffect, useState } from 'react';
export type Route = { page: string; id?: string; id2?: string };
const PAGES = ['week', 'rankings', 'watching', 'leagues', 'portfolio', 'dividends', 'about'];
export function parse(hash: string): Route {
  const h = decodeURIComponent(hash.replace(/^#/, ''));
  if (!h) return { page: 'week' };
  if (PAGES.includes(h)) return { page: h };
  for (const p of ['player', 'club']) if (h.startsWith(`${p}-`)) return { page: p, id: h.slice(p.length + 1) };
  if (h.startsWith('compare')) { const [a, b] = h.slice(8).split('--'); return { page: 'compare', id: a || undefined, id2: b || undefined }; }
  return { page: 'notfound' };
}
export const href = {
  week: '#week', rankings: '#rankings', watching: '#watching', leagues: '#leagues', portfolio: '#portfolio', about: '#about',
  player: (id: string) => `#player-${id}`, club: (id: string) => `#club-${id}`, compare: (a?: string, b?: string) => `#compare-${a ?? ''}--${b ?? ''}`,
};
let depth = 0;
/* Every in-app link goes through here, so a link to the page you're on still scrolls to the top. */
export function navigate(to: string) {
  if (to === location.hash || (to === '#week' && !location.hash)) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  depth += 1; location.hash = to;
}
export function back() { if (depth > 0) { depth -= 1; history.back(); } else location.hash = '#rankings'; }
export function useRoute() {
  const [r, setR] = useState(() => parse(location.hash));
  useEffect(() => { const on = () => { setR(parse(location.hash)); window.scrollTo({ top: 0 }); document.querySelector('main')?.focus({ preventScroll: true }); }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  return r;
}
