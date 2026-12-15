// Routes live in a plain #name (letters, digits, hyphens) so links survive inside a claude.ai artifact:
// #week, #rankings, #watching, #portfolio, #lab (what-if payouts; #dividends opens it too), #about, #player-<id>, #club-<id>, #compare-<a>--<b>.
import { useEffect, useState } from 'react';
export type Route = { page: string; id?: string; id2?: string; params?: Record<string, string>; n?: number };
const PAGES = ['week', 'rankings', 'watching', 'leagues', 'portfolio', 'lab', 'dividends', 'about', 'account'];
export function parse(hash: string): Route {
  let h: string;
  try { h = decodeURIComponent(hash.replace(/^#/, '')); } catch { return { page: 'notfound' }; }   // a hand-edited or cut-off link
  if (!h) return { page: 'week' };
  if (PAGES.includes(h)) return { page: h };
  if (h.startsWith('rankings--')) return { page: 'rankings', params: Object.fromEntries(h.slice(10).split('--').filter(Boolean).map((t) => { const i = t.indexOf('-'); return i < 0 ? [t, '1'] : [t.slice(0, i), t.slice(i + 1)]; })) };
  for (const p of ['player', 'club']) if (h.startsWith(`${p}-`)) return { page: p, id: h.slice(p.length + 1) };
  if (h.startsWith('compare')) { const [a, b] = h.slice(8).split('--'); return { page: 'compare', id: a || undefined, id2: b || undefined }; }
  return { page: 'notfound' };
}
export const href = {
  week: '#week', rankings: '#rankings', watching: '#watching', leagues: '#leagues', portfolio: '#portfolio', lab: '#lab', about: '#about', account: '#account',
  player: (id: string) => `#player-${id}`, club: (id: string) => `#club-${id}`, compare: (a?: string, b?: string) => `#compare-${a ?? ''}--${b ?? ''}`,
};
/* A rankings view as a linkable hash: #rankings--by-clubs--sort-price--league-northern-league--watched */
export const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function rankingsHash(v: Record<string, string | boolean>) {
  const t = Object.entries(v).filter(([, x]) => x !== '' && x !== false).map(([k, x]) => (x === true ? k : `${k}-${x}`));
  return t.length ? `#rankings--${t.join('--')}` : '#rankings';
}
let depth = 0;
/* Every in-app link goes through here, so a link to the page you're on still scrolls to the top. */
export function navigate(to: string) {
  if (to === location.hash || (to === '#week' && !location.hash)) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  depth += 1; location.hash = to;
}
export function back() { if (depth > 0) { depth -= 1; history.back(); } else location.hash = '#rankings'; }
export function useRoute() {
  const [r, setR] = useState<Route>(() => ({ ...parse(location.hash), n: 0 }));   // n counts real navigations
  useEffect(() => { const on = () => { setR((prev) => ({ ...parse(location.hash), n: (prev.n ?? 0) + 1 })); window.scrollTo({ top: 0 }); document.querySelector('main')?.focus({ preventScroll: true }); }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  return r;
}
