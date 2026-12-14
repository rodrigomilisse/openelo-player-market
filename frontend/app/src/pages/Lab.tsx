import { useMemo, useState } from 'react';
import { demoWallet, isDemo } from '../lib/demo';
import { Live } from '../components/Live';
import { getPool, getProjection, marketOf, type PayoutParams } from '../lib/data';
import { credits, int, toCents } from '../lib/format';
import { href } from '../lib/router';
import { useWallet } from '../lib/store';
import { Countdown } from './Portfolio';
import { SELECTION, ghostRating, statShift } from '@mock';

const pct = (x: number, d = 3) => `${(x * 100).toFixed(d)}%`;
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`;
type Stat = { g: number; a: number; nt: number };
const ZERO: Stat = { g: 0, a: 0, nt: 0 };

/* Three small number inputs: goals and assists per 90 (a change against now) and national-team minutes (points of his nation's matches). */
function Stats({ v, onChange, id, absolute }: { v: Stat; onChange: (s: Stat) => void; id: string; absolute?: boolean }) {
  const set = (k: keyof Stat) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...v, [k]: Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0 });
  return (
    <div className="stat-in">
      <label>{absolute ? 'Goals per 90' : 'Goals per 90, change'}<input id={`${id}-g`} type="number" step={0.05} min={absolute ? 0 : -1} max={2} inputMode="decimal" value={v.g} onChange={set('g')} /></label>
      <label>{absolute ? 'Assists per 90' : 'Assists per 90, change'}<input id={`${id}-a`} type="number" step={0.05} min={absolute ? 0 : -1} max={2} inputMode="decimal" value={v.a} onChange={set('a')} /></label>
      <label>{absolute ? 'National-team minutes, %' : 'National-team minutes, change in %'}<input id={`${id}-nt`} type="number" step={5} min={absolute ? 0 : -100} max={100} inputMode="numeric" value={v.nt} onChange={set('nt')} /></label>
    </div>
  );
}

/* The lab: change what the payout projection assumes, for everyone at once or player by player, and add a player who doesn't exist.
   Nothing here touches the account. */
export function Lab() {
  const real = useWallet(); const demo = isDemo(); const w = useMemo(() => (demo ? demoWallet() : real), [demo, real]);
  const base = useMemo(() => { const p = getPool(); return { balance: p.balance as number, drain: p.drain as number, shift: 0 }; }, []);
  const [params, setParams] = useState<Required<PayoutParams>>(base);
  const [avg, setAvg] = useState<Stat>(ZERO);
  const [over, setOver] = useState<Record<string, Stat>>({});
  const [ghost, setGhost] = useState({ name: 'New player', club: 1900, sel: 'regular', g: 0.3, a: 0.2, nt: 20, shares: 0 });
  const rows = Object.entries(w.positions).filter(([, p]) => p.shares > 0).map(([id, p]) => { const m = marketOf(id); return { id, shares: p.shares, m, value: p.shares * toCents(m?.price ?? 0) }; }).sort((a, b) => b.value - a.value);
  const value = rows.reduce((s, r) => s + r.value, 0);
  const eff = (id: string) => over[id] ?? avg;
  const gRating = ghostRating({ club: ghost.club, selection: SELECTION[ghost.sel] ?? 0, g: ghost.g, a: ghost.a, nt: ghost.nt });
  const positions = useMemo(() => {
    const o: Record<string, any> = Object.fromEntries(rows.map((r) => [r.id, { shares: r.shares, shift: statShift(over[r.id] ?? avg) }]));
    if (ghost.shares > 0) o.ghost = { shares: ghost.shares, ghost: { name: ghost.name.trim() || 'New player', rating: gRating } };
    return o;
  }, [rows.map((r) => `${r.id}:${r.shares}`).join(), avg, over, ghost.shares, gRating]);
  const baseOnly = useMemo(() => Object.fromEntries(rows.map((r) => [r.id, { shares: r.shares }])), [rows.map((r) => `${r.id}:${r.shares}`).join()]);
  const proj = useMemo(() => getProjection(positions, params), [positions, params]);
  const baseProj = useMemo(() => getProjection(baseOnly, base), [baseOnly, base]);
  const pool = getPool(proj.myWeight, params);
  const realNext = proj.rows.filter((r: any) => !r.ghost).reduce((s: number, r: any) => s + r.next, 0);
  const ghostRow = proj.rows.find((r: any) => r.ghost);
  const yearly = value > 0 ? (realNext * 365 * 100) / value : 0;
  const yearlyBase = value > 0 ? (baseProj.next * 365 * 100) / value : 0;   // on today's figures, whatever the controls say
  const changed = params.balance !== base.balance || params.drain !== base.drain || Object.values(positions).some((x: any) => x.shift) || !!ghostRow;
  const reset = () => { setParams(base); setAvg(ZERO); setOver({}); setGhost((g) => ({ ...g, shares: 0 })); };
  const setParam = (k: keyof PayoutParams, v: number) => setParams((p) => ({ ...p, [k]: Number.isFinite(v) && (k === 'shift' || v >= 0) ? v : p[k] }));
  const rowOf = (id: string) => proj.rows.find((x: any) => x.id === id);
  return (
    <div className="page">
      <h1>Lab</h1>
      <p className="muted">Try changes to the pool or to your players and see what they would do to your payout. Nothing here changes your account.</p>
      <section className="panel payout" aria-labelledby="pay">
        <h2 id="pay">Payout</h2>
        <div className="pay-cols">
          <div>
            <div className={`yield ${changed ? 'predicting' : ''}`}>
              <span className={`big rating ${changed ? 'frozen' : ''}`} style={{ alignItems: 'baseline', gap: 4 }}><Live value={changed ? yearlyBase : yearly} decimals={2} flash={!changed} /><span>%</span><span className="muted yr">a year</span></span>
              {changed && <span className="big pred" style={{ alignItems: 'baseline', gap: 4 }}><span aria-hidden="true" className="muted arrow">→</span><Live value={yearly} decimals={2} /><span>%</span><span className="muted yr">a year</span></span>}
            </div>
            <p className="small" style={{ marginTop: 6, color: changed ? 'var(--ink)' : 'var(--muted)' }}>{rows.length ? (changed ? <>Your prediction: <b>{yearly >= yearlyBase ? '+' : '−'}{Math.abs(yearly - yearlyBase).toFixed(2)} points</b> against the projection on today’s figures.</> : 'Projection, on today’s figures.') : 'Back a player to see a yield. You can still try buying a player below.'}</p>
            <p style={{ marginTop: 10 }}>{changed ? 'Predicted next payout ' : 'Next payout '}{changed && <s className="muted" style={{ marginRight: 6 }}>{credits(baseProj.next)}</s>}<b className="rating"><Live value={proj.next} /></b> credits{changed ? ' (predicted)' : ''}, in <Countdown at={pool.nextPayoutAt} />, at midnight UTC.</p>
            {ghostRow && <p className="small muted">Of that, {credits(ghostRow.next)} comes from {ghostRow.name}. He also dilutes everyone else’s share.</p>}
            <p className="small muted" style={{ marginTop: 6 }}>You would hold {pct(proj.weightShare)} of all the rating weight, so you get that much of the {credits(pool.payoutToday)} credit payout.</p>
          </div>
          <div>
            <div className="whatif" role="group" aria-label="Change what the projection assumes">
              <label>Credits in the pool<input type="number" min={0} step={1000} inputMode="numeric" value={params.balance} onChange={(e) => setParam('balance', e.target.valueAsNumber)} /></label>
              <label>Paid out each day, % of the pool<input type="number" min={0} max={100} step={0.05} inputMode="decimal" value={+(params.drain * 100).toFixed(3)} onChange={(e) => setParam('drain', Math.min(100, e.target.valueAsNumber) / 100)} /></label>
            </div>
            <p className="small" role="status" style={{ color: 'var(--rating)' }}>{changed ? <>This projection uses your changes, not today’s figures. <button type="button" className="link" onClick={reset}>Back to today’s figures</button></> : ''}</p>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="lab-avg">
        <h2 id="lab-avg">All your players</h2>
        <p className="small muted">Change goals, assists and national-team minutes for everyone you hold at once. A goal per 90 is worth 119 rating points, an assist 59, and playing all of his nation’s matches up to 100. Set one player differently below and he keeps his own numbers.</p>
        <Stats v={avg} onChange={setAvg} id="avg" />
        <p className="small">That is <b className="rating">{signed(statShift(avg))}</b> rating points for everyone without their own numbers.</p>
      </section>

      <section className="panel" aria-labelledby="lab-each">
        <h2 id="lab-each">Player by player</h2>
        {rows.length === 0 ? <p className="empty">You don’t hold anyone yet. <a className="link" href={href.rankings}>Find players</a> to try changes on them, or try buying a player below.</p> : (
          <div style={{ overflowX: 'auto' }}><table className="lab-table"><thead><tr><th>Player</th><th className="num">Shares</th><th>Goals per 90, change</th><th>Assists per 90, change</th><th>National minutes, change %</th><th className="num">Rating</th><th className="num">Next payout</th></tr></thead>
            <tbody>{rows.map((r) => { const e = eff(r.id), x = rowOf(r.id), own = !!over[r.id]; return (
              <tr key={r.id}>
                <td><a className="link" href={href.player(r.id)}>{r.m?.name}</a><span className="tiny faint" style={{ display: 'block' }}>{r.m?.club}{own && <> · <button type="button" className="link" onClick={() => setOver(({ [r.id]: _, ...rest }) => rest)}>use the average</button></>}</span></td>
                <td className="num">{int(r.shares)}</td>
                <td><input aria-label={`${r.m?.name}: goals per 90, change`} type="number" step={0.05} min={-1} max={2} value={e.g} onChange={(ev) => setOver((o) => ({ ...o, [r.id]: { ...(o[r.id] ?? avg), g: ev.target.valueAsNumber || 0 } }))} /></td>
                <td><input aria-label={`${r.m?.name}: assists per 90, change`} type="number" step={0.05} min={-1} max={2} value={e.a} onChange={(ev) => setOver((o) => ({ ...o, [r.id]: { ...(o[r.id] ?? avg), a: ev.target.valueAsNumber || 0 } }))} /></td>
                <td><input aria-label={`${r.m?.name}: national-team minutes, change in percent`} type="number" step={5} min={-100} max={100} value={e.nt} onChange={(ev) => setOver((o) => ({ ...o, [r.id]: { ...(o[r.id] ?? avg), nt: ev.target.valueAsNumber || 0 } }))} /></td>
                <td className="num">{int(r.m?.rating ?? 0)} <span className="rating">{statShift(e) ? `${signed(statShift(e))} → ${int((r.m?.rating ?? 0) + statShift(e))}` : ''}</span></td>
                <td className="num rating">{credits(x?.next ?? 0)}</td>
              </tr>); })}
              <tr className="cash"><td><b>Total</b></td><td /><td /><td /><td /><td /><td className="num rating"><b>{credits(realNext)}</b></td></tr>
            </tbody></table></div>)}
      </section>

      <section className="panel ghost" aria-labelledby="lab-ghost">
        <h2 id="lab-ghost">If you bought a player</h2>
        <p className="small muted">Describe a player you don’t hold, and how many shares, and see how your portfolio would move. He is only a profile for the projection above; nothing is bought.</p>
        <div className="stat-in">
          <label>Name<input type="text" value={ghost.name} maxLength={40} onChange={(e) => setGhost((g) => ({ ...g, name: e.target.value }))} /></label>
          <label>Club rating<input type="number" step={10} min={1000} max={2500} value={ghost.club} onChange={(e) => setGhost((g) => ({ ...g, club: e.target.valueAsNumber || 0 }))} /></label>
          <label>Playing time<select value={ghost.sel} onChange={(e) => setGhost((g) => ({ ...g, sel: e.target.value }))}><option value="regular">Regular starter</option><option value="rotation">Rotation</option><option value="bench">Bench</option></select></label>
          <label>Shares<input type="number" step={1} min={0} value={ghost.shares} onChange={(e) => setGhost((g) => ({ ...g, shares: Math.max(0, Math.round(e.target.valueAsNumber || 0)) }))} /></label>
        </div>
        <Stats v={{ g: ghost.g, a: ghost.a, nt: ghost.nt }} onChange={(s) => setGhost((g) => ({ ...g, ...s }))} id="ghost" absolute />
        <p className="small">{ghost.name.trim() || 'New player'} would be rated <b className="rating">{int(gRating)}</b>. {ghost.shares > 0 ? <>Your next payout would go from <b>{credits(baseProj.next)}</b> to <b className="rating">{credits(proj.next)}</b>, of which {credits(ghostRow?.next ?? 0)} is his.</> : 'Enter how many shares to see how your payout would move.'}</p>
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
