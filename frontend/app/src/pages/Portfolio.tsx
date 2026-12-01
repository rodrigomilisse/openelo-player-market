import { useEffect, useMemo, useState } from 'react';
import { Live } from '../components/Live';
import { Change, useToast } from '../components/ui';
import { getPool, getProjection, marketOf } from '../lib/data';
import { credits, int, money, shares as fmtShares, signedMoney, stamp, toCents } from '../lib/format';
import { href, navigate } from '../lib/router';
import { cancelOrder, checkOrders, simulatePayout, useWallet } from '../lib/store';

function Countdown({ at }: { at: number }) {
  const [now, setNow] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.round((at - now) / 1000));
  return <span>{Math.floor(s / 3600)}h {String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m {String(s % 60).padStart(2, '0')}s</span>;
}

export function Portfolio() {
  const w = useWallet(); const toast = useToast();
  const [all, setAll] = useState(false);
  useEffect(() => { const f = checkOrders(); if (f.length) toast(`${f.length === 1 ? 'An order' : `${f.length} orders`} filled while you were away.`); }, [toast]);
  const rows = Object.entries(w.positions).filter(([, p]) => p.shares > 0).map(([id, p]) => { const m = marketOf(id); return { id, ...p, m, value: p.shares * toCents(m?.price ?? 0) }; }).sort((a, b) => b.value - a.value);
  const value = rows.reduce((s, r) => s + r.value, 0), cost = rows.reduce((s, r) => s + r.costCents, 0);
  const proj = useMemo(() => getProjection(Object.fromEntries(rows.map((r) => [r.id, { shares: r.shares }]))), [rows.map((r) => `${r.id}:${r.shares}`).join()]);
  const pool = getPool(proj.myWeight);
  const term = (opened: number) => new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(opened + 3 * 365.25 * 864e5));
  return (
    <div className="page">
      <div className="head"><div><h1>Your portfolio</h1><p className="sub">Play credits kept in this browser. Prices, payouts and fees are illustrative. <span className="mocknote">Mock data</span></p></div></div>
      <div className="halves">
        <p className="bridge">Your players’ ratings decide what you’re paid; their prices decide what your shares are worth</p>
        <section className="half player" aria-labelledby="pay">
          <div><h2 className="lab" id="pay">Next payout, if ratings hold</h2><span className="big rating"><Live value={proj.next} /></span>
            <p className="small muted" style={{ marginTop: 8 }}>Paid in <Countdown at={pool.nextPayoutAt} />, at midnight UTC. One match either way could make it {credits(proj.low)} to {credits(proj.high)}.</p></div>
          <dl className="facts"><div><dt>Dividends received</dt><dd className="rating">{money(w.dividendsCents)}</dd></div><div><dt>Your share of the pool</dt><dd>{(proj.weightShare * 100).toFixed(3)}%</dd></div><div><dt>Pool pays today</dt><dd>{credits(pool.payoutToday)}</dd></div></dl>
          {proj.next > 0 && <button type="button" className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => { const c = simulatePayout(); toast(c ? `Paid ${money(c)} credits, as if today had ended. Preview only.` : 'Nothing to pay yet.'); }}>Pay today’s payout now (preview)</button>}
        </section>
        <section className="half share" aria-labelledby="worth">
          <div><h2 className="lab" id="worth">Credits and shares</h2><span className="big"><Live value={(w.cents + value) / 100} /></span>
            <p className="small muted" style={{ marginTop: 8 }}>{money(w.cents)} credits to spend and {money(value)} in shares, <Change v={(value - cost) / 100} fmt={(v) => signedMoney(toCents(v))} /> on what you paid.</p></div>
          <dl className="facts"><div><dt>Players held</dt><dd>{rows.length}</dd></div><div><dt>Waiting orders</dt><dd>{w.orders.length}</dd></div><div><dt>Credits to spend</dt><dd>{money(w.cents)}</dd></div></dl>
        </section>
      </div>
      <section className="section" aria-labelledby="hold-t">
        <h2 id="hold-t">Your players</h2>
        {rows.length === 0 ? (
          <div className="empty prose"><p>You don’t hold any players yet. <strong>Back a player</strong>: buy shares from fans selling, or new shares at the new-share price. <strong>Get paid every day</strong>: one pool pays the whole market, split by each player’s rating. <strong>Sell any time</strong> to fans who want him. Shares mature after three years.</p><p><a className="btn primary press" href={href.rankings}>Find a player</a></p></div>
        ) : (
          <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Player</th><th className="num">Shares</th><th className="num">Worth</th><th className="num hide-phone">Gain</th><th className="num">Pays a day</th><th className="num hide-phone">Matures</th></tr></thead>
            <tbody>{rows.map((r) => { const pr = proj.rows.find((x: any) => x.id === r.id); return <tr key={r.id} className="row" onClick={() => navigate(href.player(r.id))}><td><a href={href.player(r.id)}>{r.m?.name}</a><span className="tiny faint" style={{ display: 'block' }}>{r.m?.club}, OpenElo {int(r.m?.rating ?? 0)}</span></td><td className="num">{int(r.shares)}</td><td className="num">{money(r.value)}</td><td className="num hide-phone"><Change v={(r.value - r.costCents) / 100} fmt={(v) => signedMoney(toCents(v))} /></td><td className="num rating">{credits(pr?.next ?? 0)}</td><td className="num hide-phone muted">{term(r.opened)}</td></tr>; })}</tbody></table></div>
        )}
        {rows.length > 0 && <p className="small muted">Each day the pool pays out {(pool.drain * 100).toFixed(2)}% of its balance, split across every share held by each player’s rating. Prices never enter it.</p>}
      </section>
      {w.orders.length > 0 && (
        <section className="section" aria-labelledby="ord-t"><h2 id="ord-t">Waiting orders</h2>
          <ul className="rows">{w.orders.map((o) => <li key={o.id} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{o.side === 'buy' ? 'Buy' : 'Sell'} {fmtShares(o.shares)} of <a className="link" href={href.player(o.playerId)}>{o.name}</a> at {credits(o.limit)} or {o.side === 'buy' ? 'less' : 'more'}<span className="tiny faint" style={{ display: 'block' }}>Placed {stamp(o.at)}</span></span><button type="button" className="btn press" onClick={() => { cancelOrder(o.id); toast('Order cancelled.'); }}>Cancel</button></li>)}</ul>
        </section>)}
      {w.history.length > 0 && (
        <section className="section" aria-labelledby="act-t"><h2 id="act-t">Recent activity</h2>
          <ul className="rows">{(all ? w.history : w.history.slice(0, 6)).map((h) => <li key={h.at + h.kind} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{h.kind === 'dividend' ? `Daily payout from ${h.rows?.map((r) => r.name).join(', ')}` : `${h.kind === 'buy' ? 'Bought' : 'Sold'} ${fmtShares(h.shares ?? 0)} of ${h.name}`}<span className="tiny faint" style={{ display: 'block' }}>{stamp(h.at)}</span></span><span className={h.kind === 'dividend' ? 'rating' : h.cents > 0 ? 'up' : 'muted'}>{signedMoney(h.cents)}</span></li>)}</ul>
          {w.history.length > 6 && <button type="button" className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setAll((v) => !v)}>{all ? 'Show less' : `Show all ${w.history.length}`}</button>}
        </section>)}
    </div>
  );
}
