import { useEffect, useMemo, useState } from 'react';
import { Live } from '../components/Live';
import { Change, Segmented, useToast } from '../components/ui';
import { getPool, getProjection, marketOf } from '../lib/data';
import { credits, int, money, shares as fmtShares, signedMoney, stamp, toCents } from '../lib/format';
import { href } from '../lib/router';
import { cancelOrder, checkOrders, simulatePayout, useWallet } from '../lib/store';

function Countdown({ at }: { at: number }) {
  const [now, setNow] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.round((at - now) / 1000));
  return <span>{Math.floor(s / 3600)}h {String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m {String(s % 60).padStart(2, '0')}s</span>;
}

export function Portfolio() {
  const w = useWallet(); const toast = useToast();
  const [tab, setTab] = useState<'holdings' | 'dividends' | 'orders' | 'activity'>('holdings');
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
        </section>
        <section className="half share" aria-labelledby="worth">
          <div><h2 className="lab" id="worth">Credits and shares</h2><span className="big"><Live value={(w.cents + value) / 100} /></span>
            <p className="small muted" style={{ marginTop: 8 }}>{money(w.cents)} credits to spend and {money(value)} in shares, <Change v={(value - cost) / 100} fmt={(v) => signedMoney(toCents(v))} /> on what you paid.</p></div>
          <dl className="facts"><div><dt>Players held</dt><dd>{rows.length}</dd></div><div><dt>Open orders</dt><dd>{w.orders.length}</dd></div><div><dt>Trades</dt><dd>{w.history.filter((h) => h.kind !== 'dividend').length}</dd></div></dl>
        </section>
      </div>
      <Segmented label="Show" value={tab} onChange={setTab} options={[{ value: 'holdings', label: 'Holdings' }, { value: 'dividends', label: 'Dividends' }, { value: 'orders', label: `Orders${w.orders.length ? ` (${w.orders.length})` : ''}` }, { value: 'activity', label: 'Activity' }]} />
      {tab === 'holdings' && (rows.length === 0 ? (
        <div className="empty prose"><p>You don’t hold any players yet. <strong>Back a player</strong>: buy shares from fans selling, or new shares at the new-share price. <strong>Get paid every day</strong>: one pool pays the whole market, split by each player’s rating. <strong>Sell any time</strong> to fans who want him. Shares mature after three years.</p><p><a className="btn primary press" href={href.rankings}>Find a player</a></p></div>
      ) : (
        <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Player</th><th className="num">Shares</th><th className="num">Worth</th><th className="num hide-phone">Gain</th><th className="num">Pays a day</th><th className="num hide-phone">Matures</th></tr></thead>
          <tbody>{rows.map((r) => { const pr = proj.rows.find((x: any) => x.id === r.id); return <tr key={r.id} className="row" onClick={() => { location.hash = href.player(r.id); }}><td><a href={href.player(r.id)} onClick={(e) => e.stopPropagation()}>{r.m?.name}</a><span className="tiny faint" style={{ display: 'block' }}>{r.m?.club}, OpenElo {int(r.m?.rating ?? 0)}</span></td><td className="num">{int(r.shares)}</td><td className="num">{money(r.value)}</td><td className="num hide-phone"><Change v={(r.value - r.costCents) / 100} fmt={(v) => signedMoney(toCents(v))} /></td><td className="num rating">{credits(pr?.next ?? 0)}</td><td className="num hide-phone muted">{term(r.opened)}</td></tr>; })}</tbody></table></div>
      ))}
      {tab === 'dividends' && (
        <div className="cols">
          <section className="section" aria-labelledby="how"><h2 id="how">How your slice is worked out</h2>
            <p className="intro">Each day the pool pays out a fixed share of its balance ({(pool.drain * 100).toFixed(2)}% today, {credits(pool.payoutToday)} credits). It is split across every share held, weighted by each player’s rating, so a higher-rated player pays more per share. Prices never enter it.</p>
            <ul className="rows">{proj.rows.length === 0 ? <li className="empty">Hold a player to see your next payout here.</li> : proj.rows.map((r: any) => <li key={r.id} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto auto' }}><span>{r.name}<span className="tiny faint" style={{ display: 'block' }}>{fmtShares(r.shares)}, OpenElo {int(r.rating)}</span></span><span className="small muted">{credits(r.low)} to {credits(r.high)}</span><span className="rating">{credits(r.next)}</span></li>)}</ul>
            <button type="button" className="btn press" style={{ alignSelf: 'flex-start' }} disabled={!proj.next} onClick={() => { const c = simulatePayout(); toast(c ? `Paid ${money(c)} credits, as if today had ended. Preview only.` : 'Nothing to pay yet.'); }}>Pay today’s dividend now (preview)</button>
          </section>
          <section className="section" aria-labelledby="hist"><h2 id="hist">Payouts received</h2>
            <ul className="rows">{w.history.filter((h) => h.kind === 'dividend').length === 0 ? <li className="empty">No payouts yet. The first arrives at midnight UTC after you buy.</li> : w.history.filter((h) => h.kind === 'dividend').map((h) => <li key={h.at} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{stamp(h.at)}<span className="tiny faint" style={{ display: 'block' }}>{h.rows?.map((r) => r.name).join(', ')}</span></span><span className="rating">+{money(h.cents)}</span></li>)}</ul>
          </section>
        </div>)}
      {tab === 'orders' && (w.orders.length === 0 ? <p className="empty">No open orders. On a player, choose “At my price” to wait for a better price.</p> : (
        <ul className="rows">{w.orders.map((o) => <li key={o.id} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{o.side === 'buy' ? 'Buy' : 'Sell'} {fmtShares(o.shares)} of <a className="link" href={href.player(o.playerId)}>{o.name}</a> at {credits(o.limit)} or {o.side === 'buy' ? 'less' : 'more'}<span className="tiny faint" style={{ display: 'block' }}>Placed {stamp(o.at)}</span></span><button type="button" className="btn press" onClick={() => { cancelOrder(o.id); toast('Order cancelled.'); }}>Cancel</button></li>)}</ul>))}
      {tab === 'activity' && (w.history.length === 0 ? <p className="empty">Nothing yet. Trades and payouts will appear here.</p> : (
        <ul className="rows">{w.history.map((h) => <li key={h.at + h.kind} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{h.kind === 'dividend' ? 'Daily payout' : `${h.kind === 'buy' ? 'Bought' : 'Sold'} ${fmtShares(h.shares ?? 0)} of ${h.name}`}<span className="tiny faint" style={{ display: 'block' }}>{stamp(h.at)}</span></span><span className={h.cents > 0 ? 'up' : 'muted'}>{signedMoney(h.cents)}</span></li>)}</ul>))}
    </div>
  );
}
