import { useMemo, useState } from 'react';
import { demoWallet, isDemo } from '../lib/demo';
import { Live } from '../components/Live';
import { Slide } from '../components/Slide';
import { Segmented } from '../components/ui';
import { getPool, getProjection, marketOf, type PayoutParams } from '../lib/data';
import { credits, int, toCents, pctYear } from '../lib/format';
import { href } from '../lib/router';
import { useWallet } from '../lib/store';
import { Countdown } from './Portfolio';
import { MAX_SHIFT, SELECTION, STAT_MAX, ghostRating, scaleStats, statShift } from '@mock';

const pct = (x: number, d = 3) => `${(x * 100).toFixed(d)}%`;
const signed = (v: number, d = 0) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
type Stat = { g: number; a: number; nt: number };
const ZERO: Stat = { g: 0, a: 0, nt: 0 };

/* The three stat sliders for a change from today: goals and assists per 90, national-team minutes. */
function StatSliders({ v, onChange }: { v: Stat; onChange: (s: Stat) => void }) {
  return (
    <div className="slides">
      <Slide label="Goals per 90" value={v.g} min={-STAT_MAX.g} max={STAT_MAX.g} step={0.05} onChange={(g) => onChange({ ...v, g })} fmt={(x) => signed(x, 2)} />
      <Slide label="Assists per 90" value={v.a} min={-STAT_MAX.a} max={STAT_MAX.a} step={0.05} onChange={(a) => onChange({ ...v, a })} fmt={(x) => signed(x, 2)} />
      <Slide label="National-team minutes" value={v.nt} min={-STAT_MAX.nt} max={STAT_MAX.nt} step={5} onChange={(nt) => onChange({ ...v, nt })} fmt={(x) => `${signed(x)}%`} />
    </div>
  );
}

/* Starting points for a player you don't hold. */
const PRESETS: Record<string, { label: string; club: number; sel: string; g: number; a: number; nt: number }> = {
  star: { label: 'Star forward', club: 2100, sel: 'regular', g: 0.6, a: 0.3, nt: 70 },
  starter: { label: 'Regular starter', club: 1950, sel: 'regular', g: 0.3, a: 0.2, nt: 40 },
  rotation: { label: 'Rotation player', club: 1900, sel: 'rotation', g: 0.15, a: 0.1, nt: 10 },
  prospect: { label: 'Young prospect', club: 1800, sel: 'bench', g: 0.1, a: 0.1, nt: 0 },
};

/* The lab: change what the payout projection assumes, for everyone at once or player by player, and see how buying a player you don't hold would move
   your payout. Nothing here touches the account. */
export function Lab() {
  const real = useWallet(); const demo = isDemo(); const w = useMemo(() => (demo ? demoWallet() : real), [demo, real]);
  const base = useMemo(() => { const p = getPool(); return { balance: p.balance as number, drain: p.drain as number, shift: 0 }; }, []);
  const [params, setParams] = useState<Required<PayoutParams>>(base);
  const [avg, setAvg] = useState<Stat>(ZERO);
  const [over, setOver] = useState<Record<string, Stat>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [preset, setPreset] = useState('starter');
  const [ghost, setGhost] = useState({ club: PRESETS.starter.club, sel: PRESETS.starter.sel, g: PRESETS.starter.g, a: PRESETS.starter.a, nt: PRESETS.starter.nt, shares: 0 });
  const rows = Object.entries(w.positions).filter(([, p]) => p.shares > 0).map(([id, p]) => { const m = marketOf(id); return { id, shares: p.shares, m, value: p.shares * toCents(m?.price ?? 0) }; }).sort((a, b) => b.value - a.value);
  const value = rows.reduce((s, r) => s + r.value, 0);
  const eff = (id: string) => over[id] ?? avg;
  const gRating = ghostRating({ club: ghost.club, selection: SELECTION[ghost.sel] ?? 0, g: ghost.g, a: ghost.a, nt: ghost.nt });
  const key = rows.map((r) => `${r.id}:${r.shares}`).join();
  const held = useMemo(() => Object.fromEntries(rows.map((r) => [r.id, { shares: r.shares, shift: statShift(over[r.id] ?? avg) }])), [key, avg, over]);
  const positions = useMemo(() => ghost.shares > 0 ? { ...held, ghost: { shares: ghost.shares, ghost: { name: 'New player', rating: gRating } } } : held, [held, ghost.shares, gRating]);
  const baseOnly = useMemo(() => Object.fromEntries(rows.map((r) => [r.id, { shares: r.shares }])), [key]);
  const proj = useMemo(() => getProjection(positions, params), [positions, params]);
  const baseProj = useMemo(() => getProjection(baseOnly, base), [baseOnly, base]);
  const withOne = useMemo(() => getProjection({ ...held, ghost: { shares: 1, ghost: { name: 'New player', rating: gRating } } }, params), [held, gRating, params]);
  const pool = getPool(proj.myWeight, params);
  const realNext = proj.rows.filter((r: any) => !r.ghost).reduce((s: number, r: any) => s + r.next, 0);
  const ghostRow = proj.rows.find((r: any) => r.ghost);
  const perShare = withOne.rows.find((r: any) => r.ghost)?.next ?? 0;
  // value is in hundredths of a credit and payouts in credits: a year of payouts over the value, as a percentage
  const yearOn = (nextCredits: number, cents: number) => (cents > 0 ? (nextCredits * 365 * 100) / (cents / 100) : 0);
  const yearly = yearOn(realNext, value);
  const yearlyBase = yearOn(baseProj.next, value);   // on today's figures, whatever the controls say
  const changed = params.balance !== base.balance || params.drain !== base.drain || Object.values(held).some((x: any) => x.shift) || !!ghostRow;
  const reset = () => { setParams(base); setAvg(ZERO); setOver({}); setGhost((g) => ({ ...g, shares: 0 })); };
  const setParam = (k: keyof PayoutParams, v: number) => setParams((p) => ({ ...p, [k]: Number.isFinite(v) && (k === 'shift' || v >= 0) ? v : p[k] }));
  const rowOf = (id: string) => proj.rows.find((x: any) => x.id === id);
  const pick = (k: string) => { const q = PRESETS[k]; setPreset(k); setGhost((g) => ({ ...g, club: q.club, sel: q.sel, g: q.g, a: q.a, nt: q.nt })); };
  const edit = (patch: Partial<typeof ghost>) => { setPreset('custom'); setGhost((g) => ({ ...g, ...patch })); };
  /* the rating slider of a player you don't hold scales his club and stats together, keeping their mix */
  const scaleGhost = (target: number) => { const k = target / Math.max(1, gRating); setPreset('custom'); setGhost((g) => ({ ...g, club: Math.round(Math.max(1000, Math.min(2500, g.club * k)) / 10) * 10, g: Math.round(Math.min(1, g.g * k) * 20) / 20, a: Math.round(Math.min(0.6, g.a * k) * 20) / 20, nt: Math.round(Math.min(100, g.nt * k) / 5) * 5 })); };
  const gain = proj.next - baseProj.next;
  return (
    <div className="page">
      <div className="intro-head"><h1>Lab</h1><button type="button" className="btn press" disabled={!changed && preset === 'starter'} onClick={() => { reset(); pick('starter'); }}>Reset sliders</button></div>
      <p className="muted">Try changes to the pool or to your players and see what they would do to your payout. Nothing here changes your account.</p>
      <section className="panel payout" aria-labelledby="pay">
        <h2 id="pay">Payout</h2>
        <div className="pay-cols">
          <div>
            <div className={`yield ${changed ? 'predicting' : ''}`}>
              <span className={`big rating ${changed ? 'frozen' : ''}`} style={{ alignItems: 'baseline', gap: 4 }}><Live value={changed ? yearlyBase : yearly} decimals={2} flash={!changed} /><span>%</span><span className="muted yr">a year</span></span>
              {changed && <span className="big pred" style={{ alignItems: 'baseline', gap: 4 }}><span aria-hidden="true" className="muted arrow">→</span><Live value={yearly} decimals={2} /><span>%</span><span className="muted yr">a year</span></span>}
            </div>
            <p className="small" style={{ marginTop: 6, color: changed ? 'var(--ink)' : 'var(--muted)' }}>{rows.length ? (changed ? <>Your prediction: <b>{yearly >= yearlyBase ? '+' : '−'}{Math.abs(yearly - yearlyBase).toFixed(2)} points</b> against the projection on today’s figures.</> : 'Projection, on today’s figures.') : 'Back a player to see a yield. You can still try buying one below.'}</p>
            <p style={{ marginTop: 10 }}>{changed ? 'Predicted next payout ' : 'Next payout '}{changed && <s className="muted" style={{ marginRight: 6 }}>{credits(baseProj.next)}</s>}<b className="rating"><Live value={proj.next} /></b> credits{changed ? ' (predicted)' : ''}, in <Countdown at={pool.nextPayoutAt} />, at midnight UTC.</p>
            <p className="small muted" style={{ marginTop: 6 }}>You would hold {pct(proj.weightShare)} of all the rating weight, so you get that much of the {credits(pool.payoutToday)} credit payout.</p>
          </div>
          <div>
            <div className="slides">
              <Slide label="Credits in the pool" value={params.balance} min={0} max={Math.max(500000, base.balance * 4)} step={Math.max(1, Math.round(base.balance / 100))} onChange={(v) => setParam('balance', v)} fmt={(v) => int(v)} />
              <Slide label="Paid out each day, % of the pool" value={+(params.drain * 100).toFixed(3)} min={0} max={5} step={0.05} onChange={(v) => setParam('drain', v / 100)} fmt={(v) => `${v.toFixed(2)}%`} />
            </div>
            <p className="small" role="status" style={{ color: 'var(--rating)' }}>{changed ? <>This projection uses your changes, not today’s figures. <button type="button" className="link" onClick={reset}>Back to today’s figures</button></> : ''}</p>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="lab-avg">
        <h2 id="lab-avg">All your players</h2>
        <p className="small muted">Slide the whole portfolio’s ratings, or shape what they do. Moving the rating slider scales every player’s goals, assists and national-team minutes together, keeping their mix. A goal per 90 is worth 119 rating points, an assist 59, and all of his nation’s matches up to 100.</p>
        <div className="slides main">
          <Slide label="Portfolio ratings move by" value={statShift(avg)} min={-MAX_SHIFT} max={MAX_SHIFT} step={1} onChange={(v) => setAvg(scaleStats(avg, v))} fmt={(v) => `${signed(v)} points`} />
        </div>
        <details className="fine"><summary>Goals, assists and national team</summary><StatSliders v={avg} onChange={setAvg} /></details>
      </section>

      <section className="panel" aria-labelledby="lab-each">
        <h2 id="lab-each">Player by player</h2>
        {rows.length === 0 ? <p className="empty">You don’t hold anyone yet. <a className="link" href={href.rankings}>Find players</a> to try changes on them, or try buying one below.</p> : (
          <ul className="lab-list">
            {rows.map((r) => { const e = eff(r.id), x = rowOf(r.id), own = !!over[r.id], rating = r.m?.rating ?? 0, shown = open === r.id; return (
              <li key={r.id} className="lab-row">
                <div className="lab-row-h">
                  <div><a className="link" href={href.player(r.id)}>{r.m?.name}</a><span className="tiny faint" style={{ display: 'block' }}>{r.m?.club}, {int(r.shares)} shares{own && <> · <button type="button" className="link" onClick={() => setOver(({ [r.id]: _, ...rest }) => rest)}>use the portfolio setting</button></>}</span></div>
                  <div className="num"><b className="rating">{credits(x?.next ?? 0)}</b><span className="tiny faint" style={{ display: 'block' }}>next payout, {pctYear(r.value > 0 ? yearOn(x?.next ?? 0, r.value) : null)} a year</span></div>
                </div>
                <Slide label="Rating" value={rating + statShift(e)} min={rating - MAX_SHIFT} max={rating + MAX_SHIFT} step={1} onChange={(v) => setOver((o) => ({ ...o, [r.id]: scaleStats(e, v - rating) }))} fmt={(v) => `${int(v)}${statShift(e) ? ` (${signed(statShift(e))})` : ''}`} />
                <button type="button" className="link small" aria-expanded={shown} onClick={() => setOpen(shown ? null : r.id)}>{shown ? 'Hide stats' : 'Goals, assists, national team'}</button>
                {shown && <StatSliders v={e} onChange={(s) => setOver((o) => ({ ...o, [r.id]: s }))} />}
              </li>); })}
            <li className="lab-total"><span>All together</span><b className="rating">{credits(realNext)} <span className="small muted">({pctYear(value > 0 ? yearly : null)} a year)</span></b></li>
          </ul>)}
      </section>

      <section className="panel ghost" aria-labelledby="lab-ghost">
        <h2 id="lab-ghost">If you bought a player</h2>
        <p className="small muted">Start from a type of player, shape him, and choose how many shares. You see how your payout would move. He is only a profile for the projection; nothing is bought.</p>
        <Segmented label="Starting point" value={preset as any} onChange={(v) => v !== 'custom' && pick(v)} options={[...Object.entries(PRESETS).map(([k, q]) => ({ value: k, label: q.label })), ...(preset === 'custom' ? [{ value: 'custom', label: 'Your own' }] : [])]} />
        <div className="lab-grid">
          <div>
            <h3>His profile</h3>
            <div className="slides">
              <Slide label="Rating" value={gRating} min={1200} max={2800} step={5} onChange={scaleGhost} fmt={(v) => int(v)} hint="Moves his club and stats together" />
              <Slide label="His club’s rating" value={ghost.club} min={1400} max={2300} step={10} onChange={(club) => edit({ club })} fmt={int} />
              <Slide label="Goals per 90" value={ghost.g} min={0} max={1} step={0.05} onChange={(g) => edit({ g })} fmt={(v) => v.toFixed(2)} />
              <Slide label="Assists per 90" value={ghost.a} min={0} max={0.6} step={0.05} onChange={(a) => edit({ a })} fmt={(v) => v.toFixed(2)} />
              <Slide label="National-team minutes" value={ghost.nt} min={0} max={100} step={5} onChange={(nt) => edit({ nt })} fmt={(v) => `${v}%`} />
            </div>
            <Segmented label="How often he plays" value={ghost.sel as any} onChange={(sel) => edit({ sel })} options={[{ value: 'regular', label: 'Starter' }, { value: 'rotation', label: 'Rotation' }, { value: 'bench', label: 'Bench' }]} />
          </div>
          <div>
            <h3>What you would hold</h3>
            <Slide label="Shares" value={ghost.shares} min={0} max={Math.max(100, ...rows.map((r) => r.shares * 2))} step={1} onChange={(shares) => setGhost((g) => ({ ...g, shares }))} fmt={int} />
            <div className="outcome" aria-live="polite">
              <span className="tiny faint">Your next payout</span>
              <div className="big-line"><s className={ghost.shares ? 'muted' : 'sr'}>{credits(baseProj.next)}</s> <b className="rating">{credits(ghost.shares ? proj.next : baseProj.next)}</b>{ghost.shares > 0 && <span className={gain >= 0 ? 'up' : 'down'}> {gain >= 0 ? '+' : '−'}{credits(Math.abs(gain))}</span>}</div>
              <p className="small muted">{ghost.shares > 0 ? <>He would be rated {int(gRating)} and pay {credits(ghostRow?.next ?? 0)} of it. He takes a slice of the same pool, so each of your other players counts for a little less.</> : <>He would be rated {int(gRating)}. Each share of him pays about {credits(perShare)} a day. Slide the shares to see your total.</>}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="pool-t">
        <h2 id="pool-t">The pool</h2>
        <p className="intro">One pool pays the whole market. Each day a small share of it goes out, split by every held share’s rating weight. Payouts come once a day, at midnight UTC, from the fees traders pay.</p>
        <dl className="facts pool">
          <div><dt>Credits in the pool</dt><dd>{credits(pool.balance)}</dd></div>
          <div><dt>Of the pool paid out each day</dt><dd>{pct(pool.drain, 2)}</dd></div>
          <div><dt>Today’s payout to all holders</dt><dd>{credits(pool.payoutToday)}</dd></div>
          <div><dt>Of it is yours</dt><dd className="rating">{pct(proj.weightShare)}</dd></div>
        </dl>
      </section>

      <section className="panel" aria-labelledby="how-t">
        <h2 id="how-t">How your slice is worked out</h2>
        <dl className="formula">
          <div><dt>A player’s weight</dt><dd>10 to the power of his rating ÷ 400</dd></div>
          <div><dt>Your payout</dt><dd>today’s payout × your weight ÷ all the weight held</dd></div>
        </dl>
        <p className="small muted">A player rated 400 points higher pays ten times as much per share. What you paid for the share doesn’t matter, only his rating and how much weight everyone else holds.</p>
      </section>
    </div>
  );
}
