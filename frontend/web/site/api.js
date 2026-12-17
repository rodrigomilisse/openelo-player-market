// The site's only data access. Every function returns the read-API shape (README.md "Data contract").
//
// Where the data comes from, in order:
//   1. CONFIG.ratingsApi set: every rating request goes to rating-service (GET /meta, /players, /clubs, ...).
//   2. otherwise a data/ folder written by the guarded build (static pages for search engines).
//   3. otherwise the mock world (mock.js), for previews.
// CONFIG.marketApi set: the play wallet, positions, orders, watchlist and trades live in market-service.
// Not set: they live in this browser only. With a market backend dividends are paid once a day by market-service
// (the pool is its fee account) and the next payout is projected here from the real pool; without one it is all simulated.
import * as mock from './mock.js';
import { CONFIG } from './config.js';

const RATINGS = (CONFIG.ratingsApi || '').replace(/\/+$/, '');
const MARKET = (CONFIG.marketApi || '').replace(/\/+$/, '');

const fetchJson = (url, init) => fetch(url, init).then((r) => (r.ok ? (r.status === 204 ? null : r.json()) : null)).catch(() => null);
const fromRatings = (path) => fetchJson(`${RATINGS}/${path}`);
const fromData = (path) => fetchJson(`data/${path}`);

const meta = RATINGS ? await fromRatings('meta') : await fromData('meta.json');
// Only data that says it is real counts as real. Anything else ('research' from scraped data, or none) is
// never treated as real: the pages stay noindex and say so.
const real = !!meta && meta.source === 'real' && meta.mock !== true;
// A production build never falls back to the mock world: better a broken page than fictional players on a public domain.
if (CONFIG.production && !real) throw new Error('OpenElo: production build without real data (source "real").');
const fromBackend = RATINGS && !!meta;            // the backend answered
const live = fromBackend || real;                // ratings from real matches (backend or a real data/ build)
export const dataSource = real ? 'real' : fromBackend && meta.source === 'research' ? 'research' : 'mock';
export const isMock = !real;                     // the pages' indexing guard: anything not real stays out of search

const cache = new Map();
const get = (path) => {
  if (!cache.has(path)) cache.set(path, fromBackend ? fromRatings(path) : fromData(path));
  return cache.get(path);
};
const paths = fromBackend
  ? { player: (id) => `players/${encodeURIComponent(id)}`, club: (id) => `clubs/${encodeURIComponent(id)}`, rankings: 'players', clubs: 'clubs', leagues: 'leagues', week: 'week' }
  : { player: (id) => `players/${id}.json`, club: (id) => `clubs/${id}.json`, rankings: 'rankings.json', clubs: 'clubs.json', leagues: 'leagues.json', week: 'week.json' };

/* A simulated share price from a rating series, the same shape as the mock's (when no market backend). */
function simulatedPrice(id, ratings, dates) {
  let h = [...id].reduce((x, c) => (x * 31 + c.charCodeAt(0)) | 0, 7);
  const rnd = () => ((h = (h * 1103515245 + 12345) | 0) >>> 0) / 4294967296;
  let price = Math.exp((ratings[0] - 1650) / 160);
  return ratings.map((r, i) => {
    const fair = Math.exp((r - 1650) / 160);
    price = price + (fair - price) * 0.35 + (rnd() - 0.5) * 0.04 * fair;
    return { date: dates[i], price: Math.round(Math.max(0.05, price) * 100) / 100 };
  });
}

/* ---------------- the market backend (market-service) ---------------- */

const mk = (path, init) => fetchJson(`${MARKET}/${path}`, init);
const send = (method, path, body) => fetch(`${MARKET}/${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  .then(async (r) => { if (!r.ok) throw Object.assign(new Error(`${method} ${path}: ${r.status}`), { status: r.status }); return r.status === 204 ? null : r.json().catch(() => null); });
const marketConfig = MARKET ? await mk('market/config') : null;
const market = !!marketConfig;                   // the market backend answered
const UNIT = marketConfig?.creditUnit || 1000;   // ledger units per credit
const TICK = marketConfig?.tick || 1;
const credits = (units) => units / UNIT;         // play money on screen; amounts stay integer units in the backend
const units = (c) => Math.round(c * UNIT / TICK) * TICK;
const CREDITS_ASSET = '00000000-0000-0000-0000-000000000000';

/* Until sign-in exists (docs/adr/0022-authentication.md), the backend play account is remembered in this
   browser by its id alone; everything else about it is read from the backend. */
const USER_KEY = 'openelo-play-user';
const START_CREDITS = 10000;
async function newPlayUser() {
  const { userId } = await send('POST', 'users', { owner: 'play' });   // the server grants the starting credits
  try { localStorage.setItem(USER_KEY, userId); } catch { /* storage blocked: a new account each visit */ }
  return userId;
}
let userId = null;
let session = { signedIn: false };               // email and password sign-in (optional): { signedIn, userId, email }
const remember = (id) => { try { localStorage.setItem(USER_KEY, id); } catch { /* storage blocked */ } };
if (market) {
  session = (await mk('auth/session')) || session;
  if (session.signedIn) { userId = session.userId; remember(userId); }
  else {
    try { userId = localStorage.getItem(USER_KEY); } catch { /* */ }
    if (userId && !(await mk(`users/${userId}/watchlist`))) userId = null;   // unknown to this backend: start again
    if (!userId) userId = await newPlayUser().catch(() => null);
  }
}
const marketLive = market && !!userId;

const shareIds = new Map();                      // player id -> share id
let sharesLoaded = false;                        // shareIds holds every listed player
async function shareOf(playerId, { list = false } = {}) {
  if (shareIds.has(playerId)) return shareIds.get(playerId);
  let share = sharesLoaded && !list ? null : (await mk(`market/players/${encodeURIComponent(playerId)}/share`))?.shareId;
  // Play money: a player is listed on his first buy. With real money, listing follows the public rule (ADR-0021 A1.1).
  if (!share && list) share = (await send('POST', 'curve/shares', { playerId })).shareId;
  if (share) shareIds.set(playerId, share);
  return share || null;
}

/* ---------------- the market world: real players and, with a backend, real prices ---------------- */

if (live) {
  const r = await get(paths.rankings);
  const top = r.players;   // every ranked player gets a market row: a missing row broke his page and hid his payout
  const listed = new Map();
  if (marketLive) {
    const shares = await mk('market/shares');
    for (const s of shares || []) { listed.set(s.playerId, s); shareIds.set(s.playerId, s.shareId); }
    sharesLoaded = !!shares;
  }
  const firstMint = credits(marketConfig?.firstMintPrice || 0);
  const floorValue = marketConfig?.floorValue ?? 10 * (marketConfig?.valuePerUnit || 0);   // a player nobody backs (ADR-0023)
  const ids = new Set(top.map((p) => p.id));
  const extra = r.players.filter((p) => listed.has(p.id) && !ids.has(p.id));
  const players = [...top, ...extra].map((p) => {
    const ratings = [p.rating - p.season, p.rating - p.week, p.rating];
    const s = listed.get(p.id);
    const now = s ? credits(s.lastPrice ?? s.mintPrice) : firstMint;
    const price = marketLive
      ? [{ date: r.asOf, price: now }, { date: r.asOf, price: now }]
      : simulatedPrice(p.id, [...Array(9).fill(ratings[0]).map((x, i) => x + (ratings[1] - x) * i / 9), ratings[1], ratings[2]], Array(11).fill(r.asOf));
    return { id: p.id, name: p.name, rating: p.rating, position: p.position, club: { id: p.clubId, name: p.club, league: { name: p.league } }, price,
      market: s ? { newShare: credits(s.mintPrice), buyPrice: credits(Math.min(s.bestAsk ?? Infinity, s.mintPrice)), holders: s.holders, heldShares: s.supply, value: s.value }
        : marketLive ? { newShare: firstMint, buyPrice: firstMint, holders: 0, heldShares: 0, value: floorValue } : null };
  });
  mock.useMarketWorld({ players, ranked: players, asOf: r.asOf });
}

/* A player's share price over time from the market's trades and mints (oldest first), ending today. */
async function priceSeries(playerId, fallback) {
  const share = await shareOf(playerId);
  const points = share ? ((await mk(`market/shares/${share}/prices?days=3650&limit=5000`)) || []) : [];
  const series = points.slice().reverse().map((x) => ({ date: x.at.slice(0, 10), price: credits(x.price) }));
  const last = series.length ? series[series.length - 1].price : fallback;
  return [...(series.length ? series : [{ date: meta.asOf, price: last }]), { date: meta.asOf, price: last }];
}

async function withPrice(p) {
  if (!p) return p;
  if (marketLive) {
    const row = (await getMarket()).players.find((x) => x.id === p.id);
    return { ...p, price: await priceSeries(p.id, row ? row.price : credits(marketConfig.firstMintPrice || 0)) };
  }
  return { ...p, price: p.price || simulatedPrice(p.id, p.history.map((x) => x.rating), p.history.map((x) => x.date)) };
}

/* ---------------- ratings ---------------- */

export async function getPlayer(id) {
  const p = live ? await withPrice(await get(paths.player(id))) : mock.player(id);
  if (!p) return p;
  const row = (await getMarket()).players.find((x) => x.id === id);
  return { ...p, value: row?.value ?? null };   // market value (ADR-0023); null when he is outside the market list
}
export const getClub = async (id) => (live ? get(paths.club(id)) : mock.club(id));
// Players with no squad listing in the last 365 days come back only when asked for: they are unranked, hidden
// by default, and earn no dividend. Only the backend knows them (the static data/ build and the mock do not).
export const supportsInactive = fromBackend;
export const getRankings = async ({ inactive = false } = {}) =>
  (live ? get(inactive && fromBackend ? `${paths.rankings}?inactive=true` : paths.rankings) : mock.rankings());
export const getClubs = async () => (live ? get(paths.clubs) : mock.clubs());
export const getLeagues = async () => (live ? get(paths.leagues) : mock.leagues());
export const getWeek = async () => (live ? get(paths.week) : mock.week());
export async function search(query, limit = 8) {
  if (!live) return mock.search(query, limit);
  if (fromBackend) return (await fromRatings(`search?q=${encodeURIComponent(query)}&limit=${limit}`)) || [];
  const q = mock.slug(query);
  if (!q) return [];
  const all = await get('search.json');
  const hits = all.filter((x) => x.id.includes(q));
  return [...hits.filter((x) => x.kind === 'club').slice(0, 4), ...hits.filter((x) => x.kind === 'player')].slice(0, limit);
}

/* ---------------- market reads ---------------- */

let marketList = null;
/* Market value (ADR-0023): a player's share of the money in the market × the market's fixed total, from the
   server. The mock world has no such total, so there it is the simulated price × the live market's ratio. */
const MOCK_VALUE_PER_CREDIT = 250000;
const withValue = (m) => ({ ...m, players: m.players.map((x) => ({ ...x, value: x.value ?? Math.round((x.price || 0) * MOCK_VALUE_PER_CREDIT), buyPrice: x.buyPrice ?? Math.min(x.price || Infinity, x.newShare || Infinity) })) });
export async function getMarket() {
  if (!marketLive) return withValue(mock.market());
  if (!marketList) {
    const m = mock.market();
    const byId = new Map(mock.marketPlayers().map((p) => [p.id, p]));
    marketList = { ...m, mock: false, players: m.players.map((x) => ({ ...x, ...(byId.get(x.id)?.market || {}), week: 0, season: 0 })) };
  }
  return marketList;
}

export async function getBook(id) {
  if (!marketLive) return mock.book(id);
  const row = (await getMarket()).players.find((x) => x.id === id);
  const share = await shareOf(id);
  const firstMint = credits(marketConfig.firstMintPrice || 0);
  if (!share) return { payoutDay: 0, ...(row || {}), price: row?.price ?? firstMint, newShare: firstMint, buyPrice: firstMint, asks: [], bids: [], listed: false };
  const b = await mk(`market/shares/${share}/book?depth=20`);
  const level = (l) => ({ price: credits(l.price), shares: l.shares });
  return { payoutDay: 0, ...(row || {}), price: row?.price ?? credits(b.mintPrice), newShare: credits(b.mintPrice), buyPrice: credits(Math.min(b.asks[0]?.price ?? Infinity, b.mintPrice)), redeem: b.redeemPrice == null ? null : credits(b.redeemPrice),
    asks: b.asks.map(level), bids: b.bids.map(level), listed: true };
}

/* What a buy of `credits` or a sale of `shares` would do right now. Buys take fans' offers that are cheaper
   than a new share, then mint; sales hit fans' bids and nothing else, because shares cannot be redeemed (ADR-0021). */
export async function getQuote(id, side, amount) {
  if (!marketLive) return mock.quote(id, side, amount);
  if (!(amount > 0)) return null;
  const b = await getBook(id);
  const share = await shareOf(id);
  const fills = [];
  const payout = mock.payoutPerShare((await getMarket()).players.find((x) => x.id === id)?.rating || 0);
  if (side === 'buy') {
    let left = units(amount), shares = 0, fees = 0;
    for (const a of b.asks) {
      if (a.price >= b.newShare) break;
      const each = units(a.price) * (1 + mock.FEES.taker);
      const n = Math.min(a.shares, Math.floor(left / each));
      if (n <= 0) break;
      fills.push({ from: 'fans', shares: n, price: a.price });
      shares += n; left -= n * each; fees += n * units(a.price) * mock.FEES.taker;
    }
    const mintQuote = async (n) => (share ? mk(`curve/shares/${share}/quote?side=BUY&amount=${n}`) : null);
    const cost = async (n) => (share ? (await mintQuote(n))?.total ?? Infinity : n * marketConfig.firstMintPrice * (1 + (n - 1) / 1000));
    let lo = 0, hi = 1;
    while (hi < 1e6 && (await cost(hi)) <= left) { lo = hi; hi *= 2; }
    while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if ((await cost(mid)) <= left) lo = mid; else hi = mid; }
    if (lo) {
      const q = share ? await mintQuote(lo) : { total: await cost(lo), revenue: 0 };
      fills.push({ from: 'new', shares: lo, price: credits(q.total / lo) });
      shares += lo; left -= q.total; fees += q.revenue;
    }
    const spent = credits(units(amount) - left);
    return { side, shares, spent, fees: credits(fees), average: shares ? spent / shares : 0, fills, payoutDay: shares * payout, mint: lo };
  }
  let left = Math.floor(amount), got = 0, fees = 0, sold = 0;
  for (const bid of b.bids) {
    const n = Math.min(bid.shares, left);
    if (n <= 0) break;
    fills.push({ from: 'fans', shares: n, price: bid.price });
    got += n * units(bid.price) * (1 - mock.FEES.taker); fees += n * units(bid.price) * mock.FEES.taker; left -= n; sold += n;
  }
  // There is no redemption: whatever no fan is bidding for stays unsold (rest it as a sell order on the trade page).
  return { side, shares: sold, unsold: left, received: credits(got), fees: credits(fees), average: sold ? credits(got) / sold : 0, fills, payoutDay: sold * payout };
}

export const getPool = async (extraWeight, opts) => mock.pool(extraWeight, opts);
export const getProjection = async (positions, opts) => mock.projection(positions, opts);
export const FEES = mock.FEES;
export const marketBackend = marketLive;

/* ---------------- the play account ----------------
   { credits, positions: { id: { shares, cost, opened?, dividends? } }, watch: [ids], history: [{ at, kind, ... }], dividends, orders }
   With a market backend it is a copy of the backend's account, refreshed after every write. Without one it
   lives in this browser (FEATURES.md: accounts, wallet, positions). */
const WALLET_KEY = 'openelo-play-wallet';
const fresh = () => ({ credits: START_CREDITS, positions: {}, watch: [], history: [], dividends: 0, orders: [] });

let account = fresh();
const nameOf = (id) => mock.marketPlayers().find((p) => p.id === id)?.name || id;
async function refreshAccount() {
  if (!marketLive) return;
  const [balances, positions, watch, orders, activity, pool, paid] = await Promise.all([
    mk(`users/${userId}/balances`), mk(`users/${userId}/positions`), mk(`users/${userId}/watchlist`),
    mk(`users/${userId}/orders?status=open`), mk(`users/${userId}/activity`), mk('dividends/pool'), mk(`users/${userId}/dividends`)]);
  // the real pool feeds the projection (mock.js); without ratings behind it the numbers stay illustrative
  if (pool?.payout != null && pool.totalWeight != null) {
    mock.setLivePool({ scale: pool.ratingScale, payout: pool.payout, totalWeight: pool.totalWeight, myWeight: paid?.weight || 0,
      balance: pool.balance, drain: pool.dailyRate, nextPayoutAt: Date.parse(pool.nextPayoutAt) });
  }
  const byDay = new Map();   // dividends paid, one history line a day
  const paidBy = new Map();  // and what each player has paid you in all
  for (const d of paid?.payouts || []) paidBy.set(d.playerId, (paidBy.get(d.playerId) || 0) + d.amount);
  for (const d of paid?.payouts || []) {
    const day = byDay.get(d.day) || { at: Date.parse(`${d.day}T00:00:00Z`), kind: 'dividend', credits: 0, rows: [] };
    day.credits += d.amount; day.rows.push({ id: d.playerId, name: nameOf(d.playerId), credits: d.amount });
    byDay.set(d.day, day);
  }
  const opened = new Map();
  for (const a of (activity || []).slice().reverse()) if (a.playerId && a.shares > 0 && !opened.has(a.playerId)) opened.set(a.playerId, Date.parse(a.at));
  account = {
    credits: credits(balances?.available?.[CREDITS_ASSET] || 0),
    positions: Object.fromEntries((positions || []).filter((x) => x.playerId).map((x) => [x.playerId, { shares: x.shares, cost: credits(x.cost), opened: opened.get(x.playerId), dividends: paidBy.get(x.playerId) || 0 }])),
    watch: watch || [],
    orders: (orders || []).map((o) => ({ id: o.orderId, playerId: o.playerId, name: nameOf(o.playerId), side: o.side.toLowerCase(), shares: o.remaining, limit: credits(o.limitPrice), at: Date.parse(o.createdAt) })),
    history: [...byDay.values(), ...(activity || []).filter((a) => a.playerId && a.shares).map((a) => ({ at: Date.parse(a.at), kind: a.shares > 0 ? 'buy' : 'sell', id: a.playerId, name: nameOf(a.playerId), shares: Math.abs(a.shares), credits: credits(a.credits) }))].sort((a, b) => b.at - a.at),
    dividends: paid?.totalPaid || 0,
  };
}
await refreshAccount();

export function wallet() {
  if (marketLive) return account;
  try {
    const w = JSON.parse(localStorage.getItem(WALLET_KEY) || 'null');
    if (w && typeof w.credits === 'number') {
      if (w.holdings && !w.positions) {   // the first preview stored shares only
        w.positions = Object.fromEntries(Object.entries(w.holdings).map(([id, shares]) => [id, { shares, cost: 0 }]));
        delete w.holdings;
      }
      return { ...fresh(), ...w };
    }
  } catch { /* storage blocked */ }
  return fresh();
}
function saveWallet(w) { try { localStorage.setItem(WALLET_KEY, JSON.stringify(w)); } catch { /* storage blocked: it lasts this visit */ } }

/* Start again with 10,000 practice credits and no players (keeps the watchlist). */
export async function resetPractice() {
  if (marketLive) {
    const watch = account.watch;
    userId = await newPlayUser();
    await Promise.all(watch.map((id) => send('PUT', `users/${userId}/watchlist/${encodeURIComponent(id)}`)));
    await refreshAccount();
    return account;
  }
  const w = { ...fresh(), watch: wallet().watch };
  saveWallet(w);
  return w;
}

/* Carry out a quote from getQuote. With a backend: fans' part as a limit order at the quote's worst fan price
   (it matches on arrival; whatever the book no longer has rests as an open order), then the curve. */
export async function recordTrade(id, name, quote) {
  if (marketLive) {
    const share = await shareOf(id, { list: quote.side === 'buy' });
    const fans = quote.fills.filter((f) => f.from === 'fans');
    const fanShares = fans.reduce((s, f) => s + f.shares, 0);
    if (fanShares) {
      const price = quote.side === 'buy' ? Math.max(...fans.map((f) => f.price)) : Math.min(...fans.map((f) => f.price));
      await send('POST', 'p2p/orders', { userId, playerShare: share, side: quote.side === 'buy' ? 'BUY' : 'SELL', shareAmount: fanShares, limitPrice: units(price) });
    }
    if (quote.side === 'buy' && quote.mint) await send('POST', 'curve/mint', { userId, shareAmount: quote.mint, playerShare: share });
    marketList = null;
    await refreshAccount();
    return account;
  }
  const w = wallet();
  const pos = w.positions[id] || { shares: 0, cost: 0 };
  if (quote.side === 'buy' && !pos.shares) pos.opened = Date.now();   // the term runs from the first buy (FEATURES.md: per-lot terms)
  if (quote.side === 'buy') {
    w.credits = Math.round((w.credits - quote.spent) * 100) / 100;
    pos.shares += quote.shares; pos.cost = Math.round((pos.cost + quote.spent) * 100) / 100;
  } else {
    w.credits = Math.round((w.credits + quote.received) * 100) / 100;
    pos.cost = pos.shares ? Math.round(pos.cost * (1 - quote.shares / pos.shares) * 100) / 100 : 0;
    pos.shares -= quote.shares;
  }
  w.positions[id] = pos;
  w.history.unshift({ at: Date.now(), kind: quote.side, id, name, shares: quote.shares, credits: quote.side === 'buy' ? -quote.spent : quote.received });
  saveWallet(w);
  return w;
}

/* Watch or unwatch; the page sees the change at once, the backend gets it in the background. */
export function toggleWatch(id) {
  if (marketLive) {
    const on = !account.watch.includes(id);
    account.watch = on ? [...account.watch, id] : account.watch.filter((x) => x !== id);
    send(on ? 'PUT' : 'DELETE', `users/${userId}/watchlist/${encodeURIComponent(id)}`).catch(() => refreshAccount());
    return on;
  }
  const w = wallet();
  w.watch = w.watch.includes(id) ? w.watch.filter((x) => x !== id) : [...w.watch, id];
  saveWallet(w);
  return w.watch.includes(id);
}

/* Optional sign-in with an email and a password (market backend only). The play account you already have is kept:
   signing up gives it a sign-in, so its credits and shares stay. Signing in on another browser switches to that account. */
export const getAuth = () => ({ available: marketLive, signedIn: !!session.signedIn, email: session.email || null });
const signedAs = async (r) => { session = { signedIn: true, userId: r.userId, email: r.email }; userId = r.userId; remember(userId); await refreshAccount(); return getAuth(); };
export const signUpAccount = async (email, password) => signedAs(await send('POST', 'auth/signup', { email, password, userId }));
/* The real-money launch interest list (market backend only). Signed in, the backend mails the account's own email. */
export const joinWaitlist = async (entry) => { if (!marketLive && !MARKET) throw Object.assign(new Error('no backend'), { status: 0 }); return send('POST', 'waitlist', entry); };
export const signIn = async (email, password) => signedAs(await send('POST', 'auth/login', { email, password }));
export async function signOut() {
  await send('POST', 'auth/logout').catch(() => null);
  session = { signedIn: false };
  try { localStorage.removeItem(USER_KEY); } catch { /* */ }
  userId = await newPlayUser();   // a fresh practice account; the signed-in one is waiting behind its password
  await refreshAccount();
  return getAuth();
}

/* Limit orders: { id, playerId, name, side, shares, limit, at }. With a backend they go on the real book and
   match there; returns what filled at once. Without one they are kept in the browser and filled against the mock book. */
export async function placeOrder(order) {
  if (marketLive) {
    const share = await shareOf(order.playerId, { list: order.side === 'buy' });
    if (!share) return [];
    const { orderId } = await send('POST', 'p2p/orders', { userId, playerShare: share, side: order.side.toUpperCase(), shareAmount: order.shares, limitPrice: units(order.limit) });
    marketList = null;
    await refreshAccount();
    const open = account.orders.find((o) => o.id === orderId);
    return open && open.shares === order.shares ? [] : [{ ...order, price: order.limit }];
  }
  const w = wallet();
  w.orders = [...(w.orders || []), { ...order, id: `o${Date.now().toString(36)}`, at: Date.now() }];
  saveWallet(w);
  return checkOrders();
}
export async function cancelOrder(orderId) {
  if (marketLive) {
    await send('POST', `p2p/orders/${orderId}/cancel`, { userId });
    await refreshAccount();
    return;
  }
  const w = wallet();
  w.orders = (w.orders || []).filter((o) => o.id !== orderId);
  saveWallet(w);
}
/* Fill whatever can fill now (browser mode). With a backend the book matches by itself; this re-reads the account. */
export async function checkOrders() {
  if (marketLive) { await refreshAccount(); return []; }
  const filled = [];
  for (const o of wallet().orders || []) {
    const b = mock.book(o.playerId);
    if (!b) continue;
    const w = wallet();
    const best = o.side === 'buy' ? b.asks[0]?.price : b.bids[0]?.price;
    if (best == null || (o.side === 'buy' ? best > o.limit : best < o.limit)) continue;
    const gross = o.shares * best;
    const fees = Math.round(gross * mock.FEES.taker * 100) / 100;
    if (o.side === 'buy' && gross + fees > w.credits) continue;
    if (o.side === 'sell' && (w.positions[o.playerId]?.shares || 0) < o.shares) continue;
    await cancelOrder(o.id);
    await recordTrade(o.playerId, o.name, o.side === 'buy' ? { side: 'buy', shares: o.shares, spent: Math.round((gross + fees) * 100) / 100 }
      : { side: 'sell', shares: o.shares, received: Math.round((gross - fees) * 100) / 100 });
    filled.push({ ...o, price: best });
  }
  return filled;
}
