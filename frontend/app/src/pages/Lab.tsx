import { useMemo, useState } from 'react';
import { demoWallet, isDemo } from '../lib/demo';
import { Live } from '../components/Live';
import { Segmented } from '../components/ui';
import { getPool, getProjection, marketOf, type PayoutParams } from '../lib/data';
import { credits, toCents } from '../lib/format';
import { href, navigate } from '../lib/router';
import { useWallet } from '../lib/store';
import { Countdown } from './Portfolio';

const pct = (x: number, d = 3) => `${(x * 100).toFixed(d)}%`;

/* The lab: change what the payout projection assumes and watch your yearly yield move. Nothing here touches the account. */
export function Lab() {
  const real = useWallet(); const demo = isDemo(); const w = useMemo(() => (demo ? demoWallet() : real), [demo, real]);
  const base = useMemo(() => { const p = getPool(); return { balance: p.balance as number, drain: p.drain as number, shift: 0 }; }, []);
  const [params, setParams] = useState<Required<PayoutParams>>(base);
  const changed = params.balance !== base.balance || params.drain !== base.drain || params.shift !== 0;
  const rows = Object.entries(w.positions).filter(([, p]) => p.shares > 0).map(([id, p]) => ({ id, shares: p.shares, value: p.shares * toCents(marketOf(id)?.price ?? 0) }));
  const value = rows.reduce((s, r) => s + r.value, 0);
  const key = rows.map((r) => `${r.id}:${r.shares}`).join();
  const held = () => Object.fromEntries(rows.map((r) => [r.id, { shares: r.shares }]));
  const proj = useMemo(() => getProjection(held(), params), [key, params]);
  const baseProj = useMemo(() => getProjection(held(), base), [key, base]);
  const pool = getPool(proj.myWeight, params);
  const yearly = value > 0 ? (proj.next * 365 * 100) / value : 0;
  const yearlyBase = value > 0 ? (baseProj.next * 365 * 100) / value : 0;   // on today's figures, whatever the sliders say
  const setParam = (k: keyof PayoutParams, v: number) => setParams((p) => ({ ...p, [k]: Number.isFinite(v) && (k === 'shift' || v >= 0) ? v : p[k] }));
  return (
    <div className="page">
      <div className="intro-head"><h1>Lab</h1><Segmented label="Portfolio sections" value="lab" onChange={(v) => navigate(v === 'lab' ? href.lab : href.portfolio)} options={[{ value: 'portfolio', label: 'Portfolio' }, { value: 'lab', label: 'Lab' }]} /></div>
      <p className="muted">Try changes to the pool or to ratings and see what they would do to your payout. Nothing here changes your account.</p>
      <section className="panel payout" aria-labelledby="pay">
        <h2 id="pay">Payout</h2>
        <div className="pay-cols">
          <div>
        <div className={`yield ${changed ? 'predicting' : ''}`}>
          <span className={`big rating ${changed ? 'frozen' : ''}`} style={{ alignItems: 'baseline', gap: 4 }}><Live value={changed ? yearlyBase : yearly} decimals={2} flash={!changed} /><span>%</span><span className="muted yr">a year</span></span>
          {changed && <span className="big pred" style={{ alignItems: 'baseline', gap: 4 }}><span aria-hidden="true" className="muted arrow">→</span><Live value={yearly} decimals={2} /><span>%</span><span className="muted yr">a year</span></span>}
        </div>
        <p className="small" style={{ marginTop: 6, color: changed ? 'var(--ink)' : 'var(--muted)' }}>{rows.length ? (changed ? <>Your prediction: <b>{yearly >= yearlyBase ? '+' : '−'}{Math.abs(yearly - yearlyBase).toFixed(2)} points</b> against the projection on today’s figures.</> : 'Projection, on today’s figures.') : ''}</p>
        <p className="small muted" style={{ marginTop: 8 }}>{rows.length ? (changed ? 'Prediction: next payout times 365, over what your shares are worth, using the changes you made. Nobody can promise it.' : 'Next payout times 365, over what your shares are worth. It holds only while ratings, prices and the pool stay as they are.') : 'Back a player and his shares start earning from the next payout.'}</p>
        {rows.length > 0 && <p style={{ marginTop: 10 }}>{changed ? 'Predicted next payout ' : 'Next payout '}{changed && <s className="muted" style={{ marginRight: 6 }}>{credits(baseProj.next)}</s>}<b className="rating"><Live value={proj.next} /></b> credits{changed ? ' (predicted)' : ''}, in <Countdown at={pool.nextPayoutAt} />, at midnight UTC. One typical match each could make it anywhere from {credits(proj.low)} to {credits(proj.high)}.</p>}
        {rows.length > 0 && <p className="small muted" style={{ marginTop: 6 }}>You hold {pct(proj.weightShare)} of all the rating weight in the market, so you get that much of today’s {credits(pool.payoutToday)} credit payout.</p>}
          </div>
          <div>
          <div className="whatif" role="group" aria-label="Change what the projection assumes">
          <label>Credits in the pool<input type="number" min={0} step={1000} inputMode="numeric" value={params.balance} onChange={(e) => setParam('balance', e.target.valueAsNumber)} /></label>
          <label>Paid out each day, % of the pool<input type="number" min={0} max={100} step={0.05} inputMode="decimal" value={+(params.drain * 100).toFixed(3)} onChange={(e) => setParam('drain', Math.min(100, e.target.valueAsNumber) / 100)} /></label>
          <label className="wide">Your players’ ratings move by <b>{params.shift > 0 ? '+' : params.shift < 0 ? '−' : ''}{Math.abs(params.shift)} points</b>
            <input type="range" min={-100} max={100} step={5} value={params.shift} onChange={(e) => setParam('shift', e.target.valueAsNumber)} aria-label="Rating change in points for all your players" /></label>
        </div>
        <p className="small" role="status" style={{ color: 'var(--rating)' }}>{changed ? <>This projection uses your changes, not today’s figures. <button type="button" className="link" onClick={() => setParams(base)}>Back to today’s figures</button></> : ''}</p>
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
            <p className="small muted">A player rated 400 points higher pays ten times as much per share. What you paid for the share doesn’t matter, only his rating and how much weight everyone else holds. When more fans buy, each share’s slice gets a little thinner; when ratings across the market fall, a share in a player who held his rating is worth relatively more.</p>
      </section>
    </div>
  );
}
