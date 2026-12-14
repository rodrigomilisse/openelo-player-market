import { useEffect, useMemo, useRef, useState } from 'react';
import { demoWallet, isDemo } from '../lib/demo';
import { Chart } from '../components/Chart';
import { Live } from '../components/Live';
import { Change, Segmented, Sheet, useToast } from '../components/ui';
import { getMarket, getPool, getProjection, marketOf, type PayoutParams } from '../lib/data';
import { credits, day, int, money, shares as fmtShares, signedMoney, stamp, toCents } from '../lib/format';
import { href, navigate } from '../lib/router';
import { cancelOrder, checkOrders, useWallet, type Wallet } from '../lib/store';

function Countdown({ at }: { at: number }) {
  const [now, setNow] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.round((at - now) / 1000));
  return <span>{Math.floor(s / 3600)}h {String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m {String(s % 60).padStart(2, '0')}s</span>;
}

/* Net worth by day, rebuilt from the account's history: credits after each event plus the shares held, each at the last price traded; ends at today's real total (cents). */
function netWorth(w: Wallet, sharesWorth: number): { d: string; v: number }[] {
  const ev = w.history.filter((e) => e.kind === 'buy' || e.kind === 'sell' || e.kind === 'dividend').slice().sort((a, b) => a.at - b.at);
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  const today = { d: iso(Date.now()), v: w.cents + sharesWorth };
  if (!ev.length) return [{ d: iso(Date.now() - 7 * 86_400_000), v: today.v }, today];   // nothing yet: a flat line
  let cash = w.cents - ev.reduce((s, e) => s + e.cents, 0);
  const held = new Map<string, number>(), last = new Map<string, number>(), byDay = new Map<string, number>();
  byDay.set(iso(ev[0].at - 86_400_000), cash);
  for (const e of ev) {
    cash += e.cents;
    if (e.kind !== 'dividend' && e.id && e.shares) { held.set(e.id, (held.get(e.id) ?? 0) + (e.kind === 'buy' ? e.shares : -e.shares)); last.set(e.id, Math.abs(e.cents) / e.shares); }
    let v = cash; for (const [id, n] of held) v += n * (last.get(id) ?? 0);
    byDay.set(iso(e.at), Math.round(v));
  }
  byDay.set(today.d, today.v);
  // one point a day, carrying the last value over days with no event, so every range has a line
  const days = [...byDay.keys()].sort(); const out: { d: string; v: number }[] = []; let v = byDay.get(days[0])!;
  for (let t = Date.parse(days[0]); iso(t) <= today.d; t += 86_400_000) { v = byDay.get(iso(t)) ?? v; out.push({ d: iso(t), v }); }
  return out;
}

type Range = '1d' | '1w' | '1m' | '3m' | 'ytd' | '1y' | 'max';
const RANGE_DAYS: Record<string, number> = { '1d': 1, '1w': 7, '1m': 30, '3m': 90, '1y': 365 };
const RANGES = [{ value: '1d', label: '1D' }, { value: '1w', label: '1W' }, { value: '1m', label: '1M' }, { value: '3m', label: '3M' }, { value: 'ytd', label: 'YTD' }, { value: '1y', label: '1Y' }, { value: 'max', label: 'Max' }] as const;

const INTRO_KEY = 'openelo-market-intro';
const seenIntro = () => { try { return !!localStorage.getItem(INTRO_KEY); } catch { return false; } };
const pct = (x: number, d = 3) => `${(x * 100).toFixed(d)}%`;
const goDividends = () => document.getElementById('dividends')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

export function Portfolio({ focus }: { focus?: 'dividends' }) {
  const real = useWallet(); const demo = isDemo(); const w = useMemo(() => (demo ? demoWallet() : real), [demo, real]); const toast = useToast();
  const [all, setAll] = useState(false);
  const [intro, setIntro] = useState(() => !seenIntro());
  const base = useMemo(() => { const p = getPool(); return { balance: p.balance as number, drain: p.drain as number, shift: 0 }; }, []);
  const [params, setParams] = useState<Required<PayoutParams>>(base);
  const changed = params.balance !== base.balance || params.drain !== base.drain || params.shift !== 0;
  const [q, setQ] = useState(''); const [sort, setSort] = useState<'payout' | 'value' | 'gain' | 'shares' | 'name'>('payout');
  const [, bump] = useState(0);
  // demo only: prices drift so the figures can be seen rolling; otherwise the account is read again every 20 s
  useEffect(() => {
    const t = setInterval(() => {
      if (isDemo()) { for (const p of (getMarket()?.players ?? []).slice(0, 4)) { p.base ??= p.price; p.off = Math.max(-0.04, Math.min(0.04, (p.off ?? 0) + (Math.random() - 0.5) * 0.012)); p.price = Math.round(p.base * (1 + p.off) * 100) / 100; } bump((n) => n + 1); } else checkOrders();
    }, isDemo() ? 3000 : 20000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { checkOrders().then((f) => { if (f.length) toast(`${f.length === 1 ? 'An order' : `${f.length} orders`} filled while you were away.`); }); }, [toast]);
  useEffect(() => { if (focus === 'dividends') setTimeout(goDividends, 50); }, [focus]);
  const rows = Object.entries(w.positions).filter(([, p]) => p.shares > 0).map(([id, p]) => { const m = marketOf(id); return { id, ...p, m, value: p.shares * toCents(m?.price ?? 0) }; }).sort((a, b) => b.value - a.value);
  const value = rows.reduce((s, r) => s + r.value, 0), cost = rows.reduce((s, r) => s + r.costCents, 0);
  const proj = useMemo(() => getProjection(Object.fromEntries(rows.map((r) => [r.id, { shares: r.shares }])), params), [rows.map((r) => `${r.id}:${r.shares}`).join(), params]);
  const baseProj = useMemo(() => getProjection(Object.fromEntries(rows.map((r) => [r.id, { shares: r.shares }])), base), [rows.map((r) => `${r.id}:${r.shares}`).join(), base]);
  const pool = getPool(proj.myWeight, params);
  const paid = w.history.filter((h) => h.kind === 'dividend');
  const hi = Math.max(0.01, ...proj.rows.map((r: any) => r.high));
  const nextOf = (id: string) => proj.rows.find((x: any) => x.id === id)?.next ?? 0;
  const [allPaid, setAllPaid] = useState(false);
  const payRow = (h: (typeof paid)[number]) => <li key={h.at} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto auto' }}><span>{stamp(h.at)}</span><span className="small muted">{h.rows?.length ?? 0} {h.rows?.length === 1 ? 'player' : 'players'}</span><span className="rating">+{money(h.cents)}</span></li>;
  const gainOf = (r: any) => (r.costCents ? r.value - r.costCents : 0);
  const shown = rows.filter((r) => !q.trim() || `${r.m?.name} ${r.m?.club}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => sort === 'name' ? String(a.m?.name).localeCompare(String(b.m?.name)) : sort === 'payout' ? nextOf(b.id) - nextOf(a.id) : sort === 'value' ? b.value - a.value : sort === 'gain' ? gainOf(b) - gainOf(a) : b.shares - a.shares);
  const yearly = value > 0 ? (proj.next * 365 * 100) / value : 0;
  const yearlyBase = value > 0 ? (baseProj.next * 365 * 100) / value : 0;   // on today's figures, whatever the sliders say   // % a year on the shares, credits left out
  const [range, setRange] = useState<Range>('max');
  const nwAll = useMemo(() => netWorth(w, value), [w, value]);
  // the window's first day (a fractional index): changing the range slides it, so the line grows or shrinks from where it is
  const target = useMemo(() => {
    const n = nwAll.length; if (range === 'max') return 0;
    const year = new Date().getUTCFullYear(), ytd = nwAll.findIndex((x) => x.d >= `${year}-01-01`);
    return Math.max(0, range === 'ytd' ? (ytd < 0 ? n - 1 : ytd) : n - 1 - RANGE_DAYS[range]);
  }, [nwAll, range]);
  const [start, setStart] = useState(target); const startRef = useRef(target);
  useEffect(() => {
    const from = startRef.current, began = performance.now(); let raf = 0;
    const set = (v: number) => { startRef.current = v; setStart(v); };
    if (from === target) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { set(target); return; }
    const step = (now: number) => { const u = Math.min(1, (now - began) / 650), k = 1 - (1 - u) ** 3; set(from + (target - from) * k); if (u < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  const nw = useMemo(() => {
    const s0 = Math.min(Math.max(0, start), nwAll.length - 1), lo = Math.floor(s0), hi = Math.ceil(s0);
    if (lo === hi) return nwAll.slice(lo);
    return [{ d: nwAll[lo].d, v: nwAll[lo].v + (nwAll[hi].v - nwAll[lo].v) * (s0 - lo) }, ...nwAll.slice(hi)];
  }, [nwAll, start]);
  const dates = nw.map((x) => x.d);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => setAt(null), [range]);
  const shownWorth = at !== null && nw[at] ? nw[at].v : nw[nw.length - 1].v;
  const setParam = (k: keyof PayoutParams, v: number) => setParams((p) => ({ ...p, [k]: Number.isFinite(v) && (k === 'shift' || v >= 0) ? v : p[k] }));
  return (
    <div className="page">
      <section className="panel nw" aria-labelledby="nw-t">
        <div className="nw-head">
          <div>
            {demo && <p className="small" style={{ color: 'var(--rating)' }}><b>Demo data.</b> Invented holdings and trades, to show the layout. Nothing is saved.</p>}
            <h1 className="lab" id="nw-t">Net worth</h1>
            <span className="big nw-big" aria-live="polite"><Live value={shownWorth / 100} /></span>
            <p className="small muted nw-delta"><Change v={(shownWorth - nw[0].v) / 100} fmt={(v) => signedMoney(toCents(v))} /> since {nw.length > 1 ? day(dates[0]) : 'the start'}{at !== null ? `, on ${day(dates[at])}` : ''}</p>
          </div>
          <dl className="facts nw-facts">
            <div><dt>Credits</dt><dd><Live value={w.cents / 100} /></dd></div>
            <div><dt>Shares worth</dt><dd><Live value={value / 100} /></dd></div>
            <div><dt>Price gain on shares</dt><dd><Live value={(value - cost) / 100} /></dd></div>
            <div><dt>Dividends received</dt><dd className="rating"><Live value={w.dividendsCents / 100} /></dd></div>
          </dl>
        </div>
        <Segmented label="Time range" value={range} onChange={setRange} options={RANGES.map((r) => ({ ...r }))} />
        {nw.length > 1
          ? <Chart dates={dates} height={190} fmt={(v) => credits(v)} active={at} onActive={setAt} area series={[{ name: 'Net worth', values: nw.map((x) => x.v / 100), color: 'var(--rating)' }]} label={`Net worth over time, from ${credits(nw[0].v / 100)} to ${credits(nw[nw.length - 1].v / 100)} credits.`} />
          : <p className="empty">The line starts with your first trade.</p>}
        <p className="small muted">Play credits on a test market, with no real value.</p>
      </section>


      <section className="section" aria-labelledby="hold-t">
        <div className="intro-head"><h2 id="hold-t">Your assets</h2><a className="btn press" href={href.rankings}>Find players</a></div>
        {rows.length > 0 && (
          <div className="filters" role="group" aria-label="Find and order your players" style={{ marginBottom: 12 }}>
            <label className="sr" htmlFor="pf-q">Find a player</label><input id="pf-q" type="search" placeholder="Find a player or club…" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" style={{ flex: '1 1 200px' }} />
            <label className="sr" htmlFor="pf-sort">Order by</label>
            <select id="pf-sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} style={{ flex: '0 1 auto' }}>
              <option value="payout">Order by next payout</option><option value="value">Order by worth</option><option value="gain">Order by gain</option><option value="shares">Order by shares</option><option value="name">Order by name</option>
            </select>
          </div>
        )}
        {rows.length === 0 ? (
          <><div className="cashline"><span>Credits</span><span>{money(w.cents)}</span></div><p className="empty">You don’t hold anyone yet. <a className="link" href={href.rankings}>Find players</a> and back your first one.</p></>
        ) : (
          <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Player</th><th className="num">Shares</th><th className="num hide-phone">Paid</th><th className="num hide-phone">Price now</th><th className="num">Worth</th><th className="num hide-phone">Gain</th><th className="num hide-phone">Dividends so far</th><th className="num">Next payout</th></tr></thead>
            <tbody>{shown.map((r) => { const pr = proj.rows.find((x: any) => x.id === r.id); return (
              <tr key={r.id} className="row" onClick={() => navigate(href.player(r.id))}>
                <td><a href={href.player(r.id)}>{r.m?.name}</a><span className="tiny faint" style={{ display: 'block' }}>{r.m?.club}, OpenElo {int(r.m?.rating ?? 0)}</span></td>
                <td className="num">{int(r.shares)}</td>
                <td className="num hide-phone muted">{r.costCents ? money(Math.round(r.costCents / r.shares)) : '–'}</td>
                <td className="num hide-phone">{credits(r.m?.price ?? 0)}</td>
                <td className="num">{money(r.value)}</td>
                <td className="num hide-phone">{r.costCents ? <Change v={(r.value - r.costCents) / 100} fmt={(v) => signedMoney(toCents(v))} /> : '–'}</td>
                <td className="num hide-phone rating">{money(r.dividendsCents ?? 0)}</td>
                <td className="num rating">{credits(pr?.next ?? 0)}</td>
              </tr>); })}
              <tr className="cash"><td>Credits<span className="tiny faint" style={{ display: 'block' }}>To spend</span></td><td /><td className="hide-phone" /><td className="hide-phone" /><td className="num">{money(w.cents)}</td><td className="hide-phone" /><td className="hide-phone" /><td /></tr></tbody></table></div>
        )}
      </section>

      {w.orders.length > 0 && (
        <section className="section" aria-labelledby="ord-t"><h2 id="ord-t">Open orders</h2>
          <ul className="rows">{w.orders.map((o) => <li key={o.id} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{o.side === 'buy' ? 'Buy' : 'Sell'} {fmtShares(o.shares)} of <a className="link" href={href.player(o.playerId)}>{o.name}</a> at {o.side === 'buy' ? 'most' : 'least'} {credits(o.limit)}<span className="tiny faint" style={{ display: 'block' }}>Placed {stamp(o.at)}</span></span><button type="button" className="btn press" onClick={() => { cancelOrder(o.id); toast('Order cancelled.'); }}>Cancel</button></li>)}</ul>
        </section>)}

      <section className="section payout" aria-labelledby="pay">
        <h2 id="pay">Payout</h2>
        <div className={`yield ${changed ? 'predicting' : ''}`}>
          <span className={`big rating ${changed ? 'frozen' : ''}`} style={{ alignItems: 'baseline', gap: 4 }}><Live value={changed ? yearlyBase : yearly} decimals={2} flash={!changed} /><span>%</span><span className="muted yr">a year</span></span>
          {changed && <span className="big pred" style={{ alignItems: 'baseline', gap: 4 }}><span aria-hidden="true" className="muted arrow">→</span><Live value={yearly} decimals={2} /><span>%</span><span className="muted yr">a year</span></span>}
        </div>
        <p className="small" style={{ marginTop: 6, color: changed ? 'var(--ink)' : 'var(--muted)' }}>{rows.length ? (changed ? <>Your prediction: <b>{yearly >= yearlyBase ? '+' : '−'}{Math.abs(yearly - yearlyBase).toFixed(2)} points</b> against the projection on today’s figures.</> : 'Projection, on today’s figures.') : ''}</p>
        <p className="small muted" style={{ marginTop: 8 }}>{rows.length ? (changed ? 'Prediction: next payout times 365, over what your shares are worth, using the changes you made. Nobody can promise it.' : 'Next payout times 365, over what your shares are worth. It holds only while ratings, prices and the pool stay as they are.') : 'Back a player and his shares start earning from the next payout.'}</p>
        {rows.length > 0 && <p style={{ marginTop: 10 }}>{changed ? 'Predicted next payout ' : 'Next payout '}{changed && <s className="muted" style={{ marginRight: 6 }}>{credits(baseProj.next)}</s>}<b className="rating"><Live value={proj.next} /></b> credits{changed ? ' (predicted)' : ''}, in <Countdown at={pool.nextPayoutAt} />, at midnight UTC. One typical match each could make it anywhere from {credits(proj.low)} to {credits(proj.high)}.</p>}
        {rows.length > 0 && <p className="small muted" style={{ marginTop: 6 }}>You hold {pct(proj.weightShare)} of all the rating weight in the market, so you get that much of today’s {credits(pool.payoutToday)} credit payout.</p>}
        <div className="filters" style={{ marginTop: 12 }}><a className="btn press" href="#dividends" onClick={(e) => { e.preventDefault(); e.stopPropagation(); goDividends(); }}>How it’s worked out</a></div>
        <div className="whatif" role="group" aria-label="Change what the projection assumes">
          <label>Credits in the pool<input type="number" min={0} step={1000} inputMode="numeric" value={params.balance} onChange={(e) => setParam('balance', e.target.valueAsNumber)} /></label>
          <label>Paid out each day, % of the pool<input type="number" min={0} max={100} step={0.05} inputMode="decimal" value={+(params.drain * 100).toFixed(3)} onChange={(e) => setParam('drain', Math.min(100, e.target.valueAsNumber) / 100)} /></label>
          <label className="wide">Your players’ ratings move by <b>{params.shift > 0 ? '+' : params.shift < 0 ? '−' : ''}{Math.abs(params.shift)} points</b>
            <input type="range" min={-100} max={100} step={5} value={params.shift} onChange={(e) => setParam('shift', e.target.valueAsNumber)} aria-label="Rating change in points for all your players" /></label>
        </div>
        <p className="small" role="status" style={{ color: 'var(--rating)' }}>{changed ? <>This projection uses your changes, not today’s figures. <button type="button" className="link" onClick={() => setParams(base)}>Back to today’s figures</button></> : ''}</p>
      </section>

      <section className="section" id="dividends" aria-labelledby="div-t" style={{ scrollMarginTop: 80 }}>
        <h2 id="div-t">Dividends</h2>
        <p className="intro">One pool pays the whole market. Each day a small share of it goes out, split by every held share’s rating weight. Payouts come once a day, at midnight UTC, from the fees traders pay.</p>
        <dl className="facts pool">
          <div><dt>Credits in the pool</dt><dd>{credits(pool.balance)}</dd></div>
          <div><dt>Of the pool paid out each day</dt><dd>{pct(pool.drain, 2)}</dd></div>
          <div><dt>Today’s payout to all holders</dt><dd>{credits(pool.payoutToday)}</dd></div>
          <div><dt>Of it is yours</dt><dd className="rating">{pct(proj.weightShare)}</dd></div>
        </dl>
        <section className="section" aria-labelledby="proj-t">
          <h3 id="proj-t">Your next payout, player by player</h3>
          <p className="small muted">{changed ? 'Showing your prediction, with the changes you made above.' : 'If ratings stay as they are until the payout.'} The bar shows what one typical match (about 14 points either way) would do.</p>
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
        <section className="section" aria-labelledby="hist-t">
          <div className="intro-head"><h3 id="hist-t">Payouts received</h3>{paid.length > 5 && <button type="button" className="btn press" onClick={() => setAllPaid(true)}>More ({paid.length - 5} older)</button>}</div>
          {paid.length === 0 ? <p className="empty">No payouts yet. The first one arrives at the next payout, at midnight UTC; the projection above shows what it would be.</p> : (
            <ul className="rows">{paid.slice(0, 5).map(payRow)}</ul>)}
        </section>
          <section className="section" aria-labelledby="how-t">
            <h3 id="how-t">How your slice is worked out</h3>
            <dl className="formula">
              <div><dt>A player’s weight</dt><dd>10 to the power of his rating ÷ 400</dd></div>
              <div><dt>Your payout</dt><dd>today’s payout × your weight ÷ all the weight held</dd></div>
            </dl>
            <p className="small muted">A player rated 400 points higher pays ten times as much per share. What you paid for the share doesn’t matter, only his rating and how much weight everyone else holds. When more fans buy, each share’s slice gets a little thinner; when ratings across the market fall, a share in a player who held his rating is worth relatively more.</p>
          </section>
      </section>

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

      <Sheet open={allPaid} onClose={() => setAllPaid(false)} title="Payouts received"><ul className="rows" style={{ padding: '0 16px 24px' }}>{paid.map(payRow)}</ul></Sheet>

      {w.history.length > 0 && (
        <section className="section" aria-labelledby="act-t"><h2 id="act-t">Recent activity</h2>
          <ul className="rows">{(all ? w.history : w.history.slice(0, 6)).map((h) => <li key={h.at + h.kind} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{h.kind === 'dividend' ? `Daily payout from ${h.rows?.map((r) => r.name).join(', ')}` : `${h.kind === 'buy' ? 'Bought' : 'Sold'} ${fmtShares(h.shares ?? 0)} of ${h.name}`}<span className="tiny faint" style={{ display: 'block' }}>{stamp(h.at)}</span></span><span className={h.kind === 'dividend' ? 'rating' : h.cents > 0 ? 'up' : 'muted'}>{signedMoney(h.cents)}</span></li>)}</ul>
          {w.history.length > 6 && <button type="button" className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setAll((v) => !v)}>{all ? 'Show less' : `Show all ${w.history.length}`}</button>}
        </section>)}
    </div>
  );
}
