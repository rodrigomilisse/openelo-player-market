// Play-money wallet kept in this browser. Amounts in hundredths of a credit (integers).
import { useSyncExternalStore } from 'react';

export interface Position { shares: number; costCents: number }
export interface Wallet { cents: number; positions: Record<string, Position> }

const KEY = 'openelo-app-wallet';
const START: Wallet = { cents: 100_000, positions: {} };

function read(): Wallet {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw) as Wallet; } catch { /* storage blocked */ }
  return START;
}
let state: Wallet = read();
const listeners = new Set<() => void>();
function write(next: Wallet) {
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked: lasts this visit */ }
  listeners.forEach((l) => l());
}

export const useWallet = (): Wallet => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);

export function buy(id: string, sharesBought: number, spentCents: number) {
  const pos = state.positions[id] ?? { shares: 0, costCents: 0 };
  write({ cents: state.cents - spentCents, positions: { ...state.positions, [id]: { shares: pos.shares + sharesBought, costCents: pos.costCents + spentCents } } });
}

export function sell(id: string, sharesSold: number, receivedCents: number) {
  const pos = state.positions[id];
  if (!pos || pos.shares < sharesSold) return;
  // Average cost: selling reduces the cost basis pro rata.
  const costOut = Math.round((pos.costCents * sharesSold) / pos.shares);
  write({ cents: state.cents + receivedCents, positions: { ...state.positions, [id]: { shares: pos.shares - sharesSold, costCents: pos.costCents - costOut } } });
}

export function reset() { write(START); }
