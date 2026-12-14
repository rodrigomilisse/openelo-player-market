// The only data access. The site's api.js does the work: with the backends configured it reads ratings from
// rating-service and the market from market-service, otherwise it falls back to the mock world. The pages read
// synchronously, so each route's data is loaded first (prepare) and kept here.
import * as api from '@api';
import * as mock from '@mock';
import type { Route } from './router';

let rankings: any = null, rankingsAll = false, clubs: any[] | null = null, leagues: any = null, week: any = null, market: any = null;
const players = new Map<string, any>(), clubDocs = new Map<string, any>(), books = new Map<string, any>();
let last: Route = { page: 'week' };
const subs = new Set<() => void>();
export const onRefresh = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const supportsInactive = api.supportsInactive;
export const marketIsReal = api.marketBackend;
export const getPlayer = (id: string) => players.get(id);
export const getClub = (id: string) => clubDocs.get(id);
export const getRankings = () => rankings;
export const getClubs = () => clubs ?? [];
export const getLeagues = () => leagues;
export const getWeek = () => week;
export const getMarket = () => market;
export const getBook = (id: string) => books.get(id);
export const search = (q: string, n = 8) => api.search(q, n);
export const getQuote = (id: string, side: 'buy' | 'sell', amount: number) => api.getQuote(id, side, amount);
export type PayoutParams = mock.PayoutParams;
export const getPool = (extra = 0, o?: PayoutParams) => mock.pool(extra, o);
export const getProjection = (positions: Record<string, { shares: number; shift?: number; ghost?: { name: string; rating: number } }>, o?: PayoutParams) => mock.projection(positions, o);
export const FEES = api.FEES;
let marketById: Map<string, any> | null = null;
export const marketOf = (id: string) => { if (!marketById) marketById = new Map((market?.players ?? []).map((p: any) => [p.id, p])); return marketById.get(id); };

/* The unranked players (no match in 365 days) are fetched only when asked for. */
export async function loadInactive() { if (rankingsAll || !supportsInactive) return; rankings = await api.getRankings({ inactive: true }); rankingsAll = true; }

async function loadMarket() { market = await api.getMarket(); marketById = null; }

export async function prepare(route: Route) {
  last = route;
  const jobs: Promise<unknown>[] = [];
  const once = <T,>(have: T | null | undefined, f: () => Promise<void>) => { if (!have) jobs.push(f()); };
  switch (route.page) {
    case 'week': once(week, async () => { week = await api.getWeek(); }); break;
    case 'rankings': case 'watching': case 'leagues':
      once(rankings, async () => { rankings = await api.getRankings(); }); once(clubs, async () => { clubs = await api.getClubs(); });
      once(leagues, async () => { leagues = await api.getLeagues(); }); jobs.push(loadMarket());
      if (route.params?.inactive) jobs.push(loadInactive()); break;
    case 'player':
      jobs.push(api.getPlayer(route.id!).then((p) => { players.set(route.id!, p); }), api.getBook(route.id!).then((b) => { books.set(route.id!, b); }), loadMarket());
      once(clubs, async () => { clubs = await api.getClubs(); }); break;
    case 'club': jobs.push(api.getClub(route.id!).then((c) => { clubDocs.set(route.id!, c); })); break;
    case 'compare': {
      once(rankings, async () => { rankings = await api.getRankings(); });
      await Promise.all(jobs.splice(0));
      const ids = [route.id ?? rankings.players[0].id, route.id2 ?? rankings.players[1].id, rankings.players[0].id, rankings.players[1].id];
      jobs.push(...[...new Set(ids)].map((id) => api.getPlayer(id).then((p) => { players.set(id, p); })));
      break;
    }
    case 'portfolio': case 'lab': case 'dividends': jobs.push(loadMarket()); break;
  }
  await Promise.all(jobs);
}

/* After a trade or a cancelled order the prices, the book and the account are out of date: read them again. */
export async function refreshData() {
  books.clear(); market = null; marketById = null;
  await prepare(last);
  subs.forEach((f) => f());
}
