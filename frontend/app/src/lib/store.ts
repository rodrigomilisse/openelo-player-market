// The play-money account, kept in this browser. Ported from the stadium site's api.js so both behave alike,
// with amounts held as whole hundredths of a credit (integers) instead of floats.
import { useSyncExternalStore } from 'react';
import { FEES, getBook, getProjection } from './data';
import { toCents } from './format';

export interface Position { shares: number; costCents: number; dividendsCents: number; opened: number }
export interface Order { id: string; playerId: string; name: string; side: 'buy' | 'sell'; shares: number; limit: number; at: number }
export interface Event { at: number; kind: 'buy' | 'sell' | 'dividend'; id?: string; name?: string; shares?: number; cents: number; rows?: { id: string; name: string; cents: number }[] }
export interface Wallet { cents: number; positions: Record<string, Position>; watch: string[]; history: Event[]; dividendsCents: number; orders: Order[] }

const BASE = 'openelo-app-wallet-v3';
let KEY: string | null = null;   // set by switchWallet: the practice wallet, or the signed-in account's
const fresh = (): Wallet => ({ cents: 100_000, positions: {}, watch: [], history: [], dividendsCents: 0, orders: [] });
function load(): Wallet { if (!KEY) return fresh(); try { const w = JSON.parse(localStorage.getItem(KEY) || 'null'); if (w && typeof w.cents === 'number') return { ...fresh(), ...w }; } catch { /* blocked */ } return fresh(); }
let state = load();
const subs = new Set<() => void>();
function save(next: Wallet) { state = next; try { if (KEY) localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* lasts this visit */ } subs.forEach((f) => f()); }
/* Without an account the practice wallet lives under one key in this browser; an account has its own.
   Called by auth: sign-up keeps the practice wallet (it moves to the account), sign-out starts a fresh one. */
const PRACTICE = `${BASE}:practice`;
const keyFor = (email: string | null) => (email ? `${BASE}:${email.toLowerCase()}` : PRACTICE);
export function switchWallet(email: string | null) { const k = keyFor(email); if (k === KEY) return; KEY = k; state = load(); subs.forEach((f) => f()); }
export function attachPracticeTo(email: string) { try { localStorage.setItem(keyFor(email), JSON.stringify(state)); localStorage.removeItem(PRACTICE); } catch { /* blocked */ } KEY = null; switchWallet(email); }
export function freshPractice() { try { localStorage.removeItem(PRACTICE); } catch { /* blocked */ } KEY = null; switchWallet(null); }
export const useWallet = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
export const wallet = () => state;

export function recordTrade(id: string, name: string, side: 'buy' | 'sell', shares: number, cents: number) {
  const w = structuredClone(state);
  const pos = w.positions[id] ?? { shares: 0, costCents: 0, dividendsCents: 0, opened: Date.now() };
  if (side === 'buy') { if (!pos.shares) pos.opened = Date.now(); w.cents -= cents; pos.shares += shares; pos.costCents += cents; }
  else { w.cents += cents; pos.costCents = pos.shares ? Math.round(pos.costCents * (1 - shares / pos.shares)) : 0; pos.shares -= shares; }
  w.positions[id] = pos;
  w.history.unshift({ at: Date.now(), kind: side, id, name, shares, cents: side === 'buy' ? -cents : cents });
  save(w);
}
export function toggleWatch(id: string) { const w = structuredClone(state); w.watch = w.watch.includes(id) ? w.watch.filter((x) => x !== id) : [...w.watch, id]; save(w); return w.watch.includes(id); }
export function reset() { save(fresh()); }

/* Preview only: pay the next daily dividend now, as if the day had ended. */
export function simulatePayout() {
  const pr = getProjection(Object.fromEntries(Object.entries(state.positions).map(([k, v]) => [k, { shares: v.shares }])));
  const total = toCents(pr.next);
  if (!total) return 0;
  const w = structuredClone(state);
  w.cents += total; w.dividendsCents += total;
  for (const r of pr.rows) { const p = w.positions[r.id]; if (p) p.dividendsCents += toCents(r.next); }
  w.history.unshift({ at: Date.now(), kind: 'dividend', cents: total, rows: pr.rows.map((r: any) => ({ id: r.id, name: r.name, cents: toCents(r.next) })) });
  save(w);
  return total;
}

/* Limit orders: kept here, filled when the book reaches the price. */
export function placeOrder(o: Omit<Order, 'id' | 'at'>) { const w = structuredClone(state); w.orders = [...w.orders, { ...o, id: `o${Date.now().toString(36)}`, at: Date.now() }]; save(w); return checkOrders(); }
export function cancelOrder(id: string) { const w = structuredClone(state); w.orders = w.orders.filter((o) => o.id !== id); save(w); }
export function checkOrders() {
  const filled: (Order & { price: number })[] = [];
  for (const o of [...state.orders]) {
    const b = getBook(o.playerId); if (!b) continue;
    const best = o.side === 'buy' ? b.asks[0]?.price : b.bids[0]?.price;
    if (best == null || (o.side === 'buy' ? best > o.limit : best < o.limit)) continue;
    const gross = toCents(o.shares * best), fees = Math.round(gross * FEES.taker);
    if (o.side === 'buy' && gross + fees > state.cents) continue;
    if (o.side === 'sell' && (state.positions[o.playerId]?.shares ?? 0) < o.shares) continue;
    cancelOrder(o.id);
    recordTrade(o.playerId, o.name, o.side, o.shares, o.side === 'buy' ? gross + fees : gross - fees);
    filled.push({ ...o, price: best });
  }
  return filled;
}
