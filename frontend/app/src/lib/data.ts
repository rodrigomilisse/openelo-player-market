// The only data access. Today: the fictional mock world shared with the stadium site. Later: the read API.
import * as mock from '@mock';
export const getPlayer = (id: string) => mock.player(id);
export const getClub = (id: string) => mock.club(id);
export const getRankings = () => mock.rankings();
/* Inactive players (no match in the last 365 days) come from rating-service; the mock world has none. */
export const supportsInactive = false;
export const getClubs = () => mock.clubs();
export const getLeagues = () => mock.leagues();
export const getWeek = () => mock.week();
export const search = (q: string, n = 8) => mock.search(q, n);
export const getMarket = () => mock.market();
export const getBook = (id: string) => mock.book(id);
export const getQuote = (id: string, side: 'buy' | 'sell', amount: number) => mock.quote(id, side, amount);
export type PayoutParams = mock.PayoutParams;
export const getPool = (extra = 0, o?: PayoutParams) => mock.pool(extra, o);
export const getProjection = (positions: Record<string, { shares: number }>, o?: PayoutParams) => mock.projection(positions, o);
export const FEES = mock.FEES;
let marketById: Map<string, any> | null = null;
export const marketOf = (id: string) => { if (!marketById) marketById = new Map(getMarket().players.map((p: any) => [p.id, p])); return marketById.get(id); };
