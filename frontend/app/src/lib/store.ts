// The play-money account. With the market backend it is a copy of market-service's account (held by the site's api.js,
// refreshed after every write); without one it lives in this browser. Amounts are whole hundredths of a credit here.
import { useSyncExternalStore } from 'react';
import * as api from '@api';

export interface Position { shares: number; costCents: number; dividendsCents: number; opened: number }
export interface Order { id: string; playerId: string; name: string; side: 'buy' | 'sell'; shares: number; limit: number; at: number }
export interface Event { at: number; kind: 'buy' | 'sell' | 'dividend'; id?: string; name?: string; shares?: number; cents: number; rows?: { id: string; name: string; cents: number }[] }
export interface Wallet { cents: number; positions: Record<string, Position>; watch: string[]; history: Event[]; dividendsCents: number; orders: Order[] }

const c = (x: number | undefined) => Math.round((x || 0) * 100);
function convert(): Wallet {
  const a = api.wallet();
  return {
    cents: c(a.credits), watch: a.watch || [], dividendsCents: c(a.dividends), orders: a.orders || [],
    positions: Object.fromEntries(Object.entries(a.positions || {}).map(([id, p]: [string, any]) => [id, { shares: p.shares, costCents: c(p.cost), dividendsCents: c(p.dividends), opened: p.opened || 0 }])),
    history: (a.history || []).map((e: any) => ({ at: e.at, kind: e.kind, id: e.id, name: e.name, shares: e.shares, cents: c(e.credits),
      rows: e.rows?.map((r: any) => ({ id: r.id, name: r.name, cents: c(r.credits) })) })),
  };
}
let state = convert();
const subs = new Set<() => void>();
export function refreshWallet() { state = convert(); subs.forEach((f) => f()); }
export const useWallet = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
export const wallet = () => state;

/* Carry out a quote from getQuote: the fans' part as an order, the rest from the curve (see api.js). */
export async function recordTrade(id: string, name: string, quote: any) { await api.recordTrade(id, name, quote); refreshWallet(); }
export function toggleWatch(id: string) { const on = api.toggleWatch(id); refreshWallet(); return on; }
export async function reset() { await api.resetPractice(); refreshWallet(); }
export async function placeOrder(o: Omit<Order, 'id' | 'at'>) { const filled = await api.placeOrder({ ...o }); refreshWallet(); return filled as (Order & { price: number })[]; }
export async function cancelOrder(id: string) { await api.cancelOrder(id); refreshWallet(); }
export async function checkOrders() { const filled = await api.checkOrders(); refreshWallet(); return filled as (Order & { price: number })[]; }
