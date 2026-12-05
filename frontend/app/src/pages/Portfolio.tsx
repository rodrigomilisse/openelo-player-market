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

const INTRO_KEY = 'openelo-market-intro';
const seenIntro = () => { try { return !!localStorage.getItem(INTRO_KEY); } catch { return false; } };
const pct = (x: number, d = 3) => `${(x * 100).toFixed(d)}%`;
const goDividends = () => document.getElementById('dividends')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

export function Portfolio({ focus }: { focus?: 'dividends' }) {
  const w = useWallet(); const toast = useToast();
  const [all, setAll] = useState(false);
  const [intro, setIntro] = useState(() => !seenIntro());
  const [paidNote, setPaidNote] = useState('');
  useEffect(() => { const f = checkOrders(); if (f.length) toast(`${f.length === 1 ? 'An order' : `${f.length} orders`} filled while you were away.`); }, [toast]);
  useEffect(() => { if (focus === 'dividends') setTimeout(goDividends, 50); }, [focus]);
  const rows = Object.entries(w.positions).filter(([, p]) => p.shares > 0).map(([id, p]) => { const m = marketOf(id); return { id, ...p, m, value: p.shares * toCents(m?.price ?? 0) }; }).sort((a, b) => b.value - a.value);
  const value = rows.reduce((s, r) => s + r.value, 0), cost = rows.reduce((s, r) => s + r.costCents, 0);
  const proj = useMemo(() => getProjection(Object.fromEntries(rows.map((r) => [r.id, { shares: r.shares }]))), [rows.map((r) => `${r.id}:${r.shares}`).join()]);
  const pool = getPool(proj.myWeight);
  const term = (opened: number) => new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(opened + 3 * 365.25 * 864e5));
  const paid = w.history.filter((h) => h.kind === 'dividend');
  const hi = Math.max(0.01, ...proj.rows.map((r: any) => r.high));
  const simulate = () => { const c = simulatePayout(); setPaidNote(c ? `Paid ${money(c)} credits across ${proj.rows.length} ${proj.rows.length === 1 ? 'player' : 'players'}. Preview only: the real payout runs once a day.` : ''); };
  return (
    <div className="page">
      <div className="head"><div><h1>Your portfolio</h1><p className="sub">Play credits kept in this browser. Prices, payouts and fees are illustrative. <span className="mocknote">Mock data</span></p></div></div>

      {intro && (
        <section className="panel intro" aria-labelledby="intro-t">
          <div className="intro-head"><h2 id="intro-t">How the market works</h2><button type="button" className="btn press" onClick={() => { setIntro(false); try { localStorage.setItem(INTRO_KEY, '1'); } catch { /* blocked */ } }}>Got it</button></div>
          <ol className="steps">
            <li><strong>Back a player.</strong> Buy shares from fans selling, or new shares at the new-share price.</li>
            <li><strong>Get paid every day.</strong> One pool pays the whole market, split by each player’s rating. The higher his OpenElo, the more each share earns.</li>
            <li><strong>Sell to fans.</strong> You sell to a fan who is bidding, at the price they’ll pay. The platform doesn’t buy shares back.</li>
          </ol>
        </section>
      )}

      <div className="halves">
        <p className="bridge">Your players’ ratings decide what you’re paid; their prices decide what your shares are worth</p>
        <section className="half player" aria-labelledby="pay">
          <div><h2 className="lab" id="pay">Next payout, if ratings hold</h2><span className="big rating"><Live value={rows.length ? proj.next : 0} /></span>
            <p className="small muted" style={{ marginTop: 8 }}>{rows.length ? <>Paid in <Countdown at={pool.nextPayoutAt} />, at midnight UTC. One typical match each could make it anywhere from {credits(proj.low)} to {credits(proj.high)}.</> : 'Back a player and his shares start earning from the next payout.'}</p>
            {rows.length > 0 && <p className="small muted" style={{ marginTop: 6 }}>You hold {pct(proj.weightShare)} of all the rating weight in the market, so you get that much of today’s {credits(pool.payoutToday)} credit payout.</p>}</div>
          <div className="filters">
            <button type="button" className="btn primary press" disabled={!rows.length} onClick={simulate}>Simulate the next payout</button>
            <a className="btn press" href="#dividends" onClick={(e) => { e.preventDefault(); e.stopPropagation(); goDividends(); }}>How it’s worked out</a>
          </div>
          {paidNote && <p className="small" role="status">{paidNote}</p>}
        </section>
        <section className="half share" aria-labelledby="worth">
          <div><h2 className="lab" id="worth">Total, credits and shares</h2><span className="big"><Live value={(w.cents + value) / 100} /></span></div>
          <dl className="facts">
            <div><dt>Credits to spend</dt><dd>{money(w.cents)}</dd></div>
            <div><dt>Shares worth</dt><dd>{money(value)}</dd></div>
            <div><dt>Price gain on shares</dt><dd><Change v={(value - cost) / 100} fmt={(v) => signedMoney(toCents(v))} /></dd></div>
            <div><dt>Dividends received</dt><dd className="rating">{money(w.dividendsCents)}</dd></div>
          </dl>
        </section>
      </div>

      <section className="section" aria-labelledby="hold-t">
        <div className="intro-head"><h2 id="hold-t">Your players</h2><a className="btn press" href={href.rankings}>Find players</a></div>
        {rows.length === 0 ? (
          <p className="empty">You don’t hold anyone yet. <a className="link" href={href.rankings}>Find players</a> and back your first one.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Player</th><th className="num">Shares</th><th className="num hide-phone">Paid</th><th className="num hide-phone">Price now</th><th className="num">Worth</th><th className="num hide-phone">Gain</th><th className="num hide-phone">Dividends so far</th><th className="num">Next payout</th><th className="num hide-phone">Matures</th></tr></thead>
            <tbody>{rows.map((r) => { const pr = proj.rows.find((x: any) => x.id === r.id); return (
              <tr key={r.id} className="row" onClick={() => navigate(href.player(r.id))}>
                <td><a href={href.player(r.id)}>{r.m?.name}</a><span className="tiny faint" style={{ display: 'block' }}>{r.m?.club}, OpenElo {int(r.m?.rating ?? 0)}</span></td>
                <td className="num">{int(r.shares)}</td>
                <td className="num hide-phone muted">{r.costCents ? money(Math.round(r.costCents / r.shares)) : '–'}</td>
                <td className="num hide-phone">{credits(r.m?.price ?? 0)}</td>
                <td className="num">{money(r.value)}</td>
                <td className="num hide-phone">{r.costCents ? <Change v={(r.value - r.costCents) / 100} fmt={(v) => signedMoney(toCents(v))} /> : '–'}</td>
                <td className="num hide-phone rating">{money(r.dividendsCents ?? 0)}</td>
                <td className="num rating">{credits(pr?.next ?? 0)}</td>
                <td className="num hide-phone muted">{term(r.opened)}</td>
              </tr>); })}</tbody></table></div>
        )}
      </section>

      {w.orders.length > 0 && (
        <section className="section" aria-labelledby="ord-t"><h2 id="ord-t">Open orders</h2>
          <ul className="rows">{w.orders.map((o) => <li key={o.id} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{o.side === 'buy' ? 'Buy' : 'Sell'} {fmtShares(o.shares)} of <a className="link" href={href.player(o.playerId)}>{o.name}</a> at {o.side === 'buy' ? 'most' : 'least'} {credits(o.limit)}<span className="tiny faint" style={{ display: 'block' }}>Placed {stamp(o.at)}</span></span><button type="button" className="btn press" onClick={() => { cancelOrder(o.id); toast('Order cancelled.'); }}>Cancel</button></li>)}</ul>
        </section>)}

      <section className="section" id="dividends" aria-labelledby="div-t" style={{ scrollMarginTop: 80 }}>
        <h2 id="div-t">Dividends</h2>
        <p className="intro">One pool pays the whole market. Each day a small share of it goes out, split by every held share’s rating weight. <span className="mocknote">Mock model</span> Pool size, drain and payouts are illustrative; the real rules are still being set.</p>
        <dl className="facts pool">
          <div><dt>Credits in the pool</dt><dd>{credits(pool.balance)}</dd></div>
          <div><dt>Of the pool paid out each day</dt><dd>{pct(pool.drain, 2)}</dd></div>
          <div><dt>Today’s payout to all holders</dt><dd>{credits(pool.payoutToday)}</dd></div>
          <div><dt>Of it is yours</dt><dd className="rating">{pct(proj.weightShare)}</dd></div>
        </dl>
        <div className="cols">
          <section className="section" aria-labelledby="how-t">
            <h3 id="how-t">How your slice is worked out</h3>
            <dl className="formula">
              <div><dt>A player’s weight</dt><dd>10 to the power of his rating ÷ 400</dd></div>
              <div><dt>Your payout</dt><dd>today’s payout × your weight ÷ all the weight held</dd></div>
            </dl>
            <p className="small muted">A player rated 400 points higher pays ten times as much per share. What you paid for the share doesn’t matter, only his rating and how much weight everyone else holds. When more fans buy, each share’s slice gets a little thinner; when ratings across the market fall, a share in a player who held his rating is worth relatively more.</p>
          </section>
          <section className="section" aria-labelledby="hist-t">
            <h3 id="hist-t">Payouts received</h3>
            {paid.length === 0 ? <p className="empty">No payouts yet. Use “Simulate the next payout” above to see how one lands.</p> : (
              <ul className="rows">{paid.map((h) => <li key={h.at} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto auto' }}><span>{stamp(h.at)}</span><span className="small muted">{h.rows?.length ?? 0} {h.rows?.length === 1 ? 'player' : 'players'}</span><span className="rating">+{money(h.cents)}</span></li>)}</ul>)}
          </section>
        </div>
        <section className="section" aria-labelledby="proj-t">
          <h3 id="proj-t">Your next payout, player by player</h3>
          <p className="small muted">If ratings stay as they are until the payout. The bar shows what one typical match (about 14 points either way) would do.</p>
          {proj.rows.length === 0 ? <p className="empty">Nothing to pay yet. <a className="link" href={href.rankings}>Back a player</a> and his next payout shows here.</p> : (
            <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Player</th><th className="num">Shares</th><th className="num hide-phone">Weight share</th><th className="hide-phone">One match either way</th><th className="num">Next payout</th></tr></thead>
              <tbody>{proj.rows.slice().sort((a: any, b: any) => b.next - a.next).map((r: any) => (
                <tr key={r.id}>
                  <td><a className="link" href={href.player(r.id)}>{r.name}</a><span className="tiny faint" style={{ display: 'block' }}>{r.club}, OpenElo {int(r.rating)}</span></td>
                  <td className="num">{int(r.shares)}</td>
                  <td className="num hide-phone muted">{pct(r.weightShare, 4)}</td>
                  <td className="hide-phone"><span className="range" title={`${credits(r.low)} to ${credits(r.high)}`}><i style={{ left: `${(r.low / hi) * 100}%`, right: `${100 - (r.high / hi) * 100}%` }} /><b style={{ left: `${(r.next / hi) * 100}%` }} /></span><span className="sr">{credits(r.low)} to {credits(r.high)}</span></td>
                  <td className="num rating">{credits(r.next)}</td>
                </tr>))}
                <tr><td><b>Total</b></td><td /><td className="num hide-phone muted">{pct(proj.weightShare, 4)}</td><td className="hide-phone muted small">{credits(proj.low)} to {credits(proj.high)}</td><td className="num rating"><b>{credits(proj.next)}</b></td></tr>
              </tbody></table></div>)}
        </section>
      </section>

      {w.history.length > 0 && (
        <section className="section" aria-labelledby="act-t"><h2 id="act-t">Recent activity</h2>
          <ul className="rows">{(all ? w.history : w.history.slice(0, 6)).map((h) => <li key={h.at + h.kind} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{h.kind === 'dividend' ? `Daily payout from ${h.rows?.map((r) => r.name).join(', ')}` : `${h.kind === 'buy' ? 'Bought' : 'Sold'} ${fmtShares(h.shares ?? 0)} of ${h.name}`}<span className="tiny faint" style={{ display: 'block' }}>{stamp(h.at)}</span></span><span className={h.kind === 'dividend' ? 'rating' : h.cents > 0 ? 'up' : 'muted'}>{signedMoney(h.cents)}</span></li>)}</ul>
          {w.history.length > 6 && <button type="button" className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setAll((v) => !v)}>{all ? 'Show less' : `Show all ${w.history.length}`}</button>}
        </section>)}
    </div>
  );
}
