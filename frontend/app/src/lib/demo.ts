// ?demo on the app address: a made-up account (real players, invented trades) so the portfolio can be seen filled in. Nothing is saved.
import { getMarket } from './data';
import type { Event, Wallet } from './store';

export const isDemo = () => /[?&]demo\b/.test(location.search);
export function demoWallet(): Wallet {
  const day = 86_400_000, now = Date.now(), players = (getMarket()?.players ?? []).slice(0, 4);
  const history: Event[] = [], positions: Wallet['positions'] = {};
  let cents = 1_000_000, dividends = 0;
  players.forEach((p: any, i: number) => {
    const price = Math.round((p.base ?? p.price ?? 110) * 100), start = [38, 30, 21, 12][i], pay = price * [0.84, 0.92, 0.88, 0.96][i], big = [12, 8, 20, 5][i];
    let shares = 0, cost = 0;
    for (let k = 0; k < 6; k++) {
      const age = start - k * ((start - 2) / 5), px = Math.round(pay + (price * 0.99 - pay) * (k / 5)), n = k === 0 ? big : 1;
      history.push({ at: now - age * day, kind: 'buy', id: p.id, name: p.name, shares: n, cents: -n * px });
      cents -= n * px; shares += n; cost += n * px;
    }
    positions[p.id] = { shares, costCents: cost, dividendsCents: 0, opened: now - start * day };
  });
  for (let d = 30; d >= 1; d--) {
    const amount = Math.round((0.18 + (30 - d) * 0.012) * 100);
    history.push({ at: now - d * day, kind: 'dividend', cents: amount, rows: players.map((p: any) => ({ id: p.id, name: p.name, cents: Math.round(amount / players.length) })) });
    cents += amount; dividends += amount;
  }
  players.forEach((p: any) => { positions[p.id].dividendsCents = Math.round(dividends / players.length); });
  return { cents, positions, watch: [], history: history.sort((a, b) => b.at - a.at), dividendsCents: dividends, orders: [] };
}
