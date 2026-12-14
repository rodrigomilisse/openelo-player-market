// Shared by the Market pages: the directors'-box scene, money formatting, and the reader's positions priced now.
import { immersive, squadFormation, fieldFormation, BOX } from './scene.js';
import { getMarket, getProjection, wallet } from './api.js';

export const cr = (v) => (Math.round(v * 100) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const signedCr = (v) => (v > 0.004 ? `+${cr(v)}` : v < -0.004 ? `−${cr(-v)}` : '0.00');
export const tone = (v) => (v > 0.004 ? 'gain' : v < -0.004 ? 'loss' : '');
export const tradeUrl = (id) => `trade.html?id=${encodeURIComponent(id)}`;

export function spark(values, { w = 100, h = 26 } = {}) {
  const lo = Math.min(...values), hi = Math.max(...values);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${(i / (values.length - 1)) * w},${h - 3 - ((v - lo) / (hi - lo || 1)) * (h - 6)}`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path d="${d}" fill="none" stroke="var(--up)" stroke-width="1.6"/></svg>`;
}

let marketCache = null;
export async function marketById() {
  if (!marketCache) { const m = await getMarket(); marketCache = new Map(m.players.map((p) => [p.id, p])); }
  return marketCache;
}

/* Everything the reader holds, priced now, with the next payout if ratings stay as they are. */
export async function portfolio(opts) {
  const byId = await marketById();
  const w = isDemo() ? demoWallet(byId) : wallet();
  if (isDemo()) for (const p of byId.values()) { p.base ??= p.price; p.off = Math.max(-0.04, Math.min(0.04, (p.off || 0) + (Math.random() - 0.5) * 0.012)); p.price = Math.round(p.base * (1 + p.off) * 100) / 100; }   // demo only: prices drift so the figures can be seen rolling
  const proj = await getProjection(w.positions, opts);
  const next = new Map(proj.rows.map((r) => [r.id, r]));
  const rows = Object.entries(w.positions).filter(([, x]) => x.shares > 0).map(([id, x]) => ({ id, ...x, p: byId.get(id), proj: next.get(id) })).filter((x) => x.p)
    .map((x) => ({ ...x, value: x.shares * x.p.price, gain: x.shares * x.p.price - x.cost }));
  rows.sort((a, b) => b.value - a.value);
  const value = rows.reduce((s, x) => s + x.value, 0), cost = rows.reduce((s, x) => s + x.cost, 0);
  return { w, rows, proj, value, cost, gain: value - cost };
}

/* The box: your squad below, lit by what each player will pay next. */
let scene = null;
/* Lean the background in a little: 0 is the usual view. */
export const zoomScene = (z) => scene?.zoom?.(z);
export async function boxScene() {
  const { rows } = await portfolio();
  const top = Math.max(0, ...rows.map((r) => r.proj?.next || 0));
  const squad = squadFormation(rows.map((r) => ({ position: r.p.position, shares: r.shares, brightness: top ? (r.proj?.next || 0) / top : 0 })));
  scene = immersive({
    formations: [squad, squad, fieldFormation()],
    palette: ['#FFD66B', '#FFD66B', '#7FA7D8'], alt: '#5A7AA8', spark: '#FFE9A8', dim: rows.length ? 0.55 : 0.35, shiftRight: 0,
    keyframes: BOX,
  });
}

export function countdown(el, at) {
  const tick = () => {
    if (!el.isConnected && !document.contains(el)) return;
    const s = Math.max(0, Math.round((at - Date.now()) / 1000));
    el.textContent = `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m ${String(s % 60).padStart(2, '0')}s`;
  };
  tick();
  return setInterval(tick, 1000);
}

/* Net worth over time, rebuilt from the account's history: credits after each event plus the shares held, each at the last price traded.
   It ends at today's real total. [{ at, v }], oldest first. */
export function netWorthSeries(w, sharesWorth) {
  const ev = (w.history || []).filter((e) => e.kind === 'buy' || e.kind === 'sell' || e.kind === 'dividend').slice().sort((a, b) => a.at - b.at);
  const now = { at: Date.now(), v: w.credits + sharesWorth };
  if (!ev.length) return [{ at: now.at - 7 * 86400000, v: now.v }, now];   // nothing yet: a flat line
  let cash = w.credits - ev.reduce((s, e) => s + e.credits, 0);
  const held = new Map(), last = new Map();
  const pts = [{ at: ev[0].at - 1, v: cash }];
  for (const e of ev) {
    cash += e.credits;
    if (e.kind !== 'dividend' && e.shares) {
      held.set(e.id, (held.get(e.id) || 0) + (e.kind === 'buy' ? e.shares : -e.shares));
      last.set(e.id, Math.abs(e.credits) / e.shares);
    }
    let v = cash; for (const [id, n] of held) v += n * (last.get(id) || 0);
    pts.push({ at: e.at, v });
  }
  pts.push(now);
  return pts;
}

/* ?demo on the page: a made-up account (real players, invented trades) so the layout can be seen filled in. Nothing is saved. */
export const isDemo = () => /[?&]demo\b/.test(location.search);
export function demoWallet(byId) {
  const day = 86400000, now = Date.now(), ids = [...byId.keys()].slice(0, 4);
  const history = [], positions = {};
  let credits = 10000, dividends = 0;
  ids.forEach((id, i) => {
    const p = byId.get(id), price = p.base ?? p.price ?? 110, start = [38, 30, 21, 12][i], pay = price * [0.84, 0.92, 0.88, 0.96][i], big = [12, 8, 20, 5][i];
    let shares = 0, cost = 0;
    for (let k = 0; k < 6; k++) {
      const age = start - k * ((start - 2) / 5), px = pay + (price * 0.99 - pay) * (k / 5), n = k === 0 ? big : 1;
      history.push({ at: now - age * day, kind: 'buy', id, name: p.name, shares: n, credits: -n * px });
      credits -= n * px; shares += n; cost += n * px;
    }
    positions[id] = { shares, cost, opened: now - start * day, dividends: 0 };
  });
  for (let d = 30; d >= 1; d--) {
    const amount = 0.18 + (30 - d) * 0.012;
    history.push({ at: now - d * day, kind: 'dividend', credits: amount, rows: ids.map((id) => ({ id, name: byId.get(id).name, credits: amount / ids.length })) });
    credits += amount; dividends += amount;
  }
  ids.forEach((id) => { positions[id].dividends = dividends / ids.length; });
  return { credits, positions, watch: [], history: history.sort((a, b) => b.at - a.at), dividends, orders: [] };
}

/* A figure that rolls digit by digit when it changes, with a brief blue (up) or orange (down) tint and arrow: the same as the app's player page.
   Needs the number-flow element from the CDN; without it the figure is plain text. */
let flowReady = false;
try { await import('https://cdn.jsdelivr.net/npm/number-flow@0.6.2/+esm'); flowReady = !!customElements.get('number-flow'); } catch { /* plain text */ }
export function roll(el, value, { decimals = 2, signed = false, flash = true } = {}) {
  if (!el) return;
  if (!flowReady) { el.textContent = (signed && value > 0 ? '+' : '') + value.toLocaleString('en-GB', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }); return; }
  let nf = el.querySelector('number-flow'), tick = el.querySelector('.tick');
  const first = !nf;
  if (first) {
    el.classList.add('live'); el.textContent = '';
    nf = document.createElement('number-flow'); nf.locales = 'en-GB';
    tick = document.createElement('span'); tick.className = 'tick'; tick.setAttribute('aria-hidden', 'true');
    el.append(nf, tick);
  }
  nf.format = { minimumFractionDigits: decimals, maximumFractionDigits: decimals, ...(signed ? { signDisplay: 'exceptZero' } : {}) };
  const prev = el._v; el._v = value; nf.update(value);
  if (first || !flash || value === prev) return;
  const up = value > prev;
  el.classList.remove('fl-up', 'fl-down'); el.classList.add(up ? 'fl-up' : 'fl-down');
  tick.textContent = up ? '↑' : '↓'; tick.classList.add('show');
  clearTimeout(el._t); el._t = setTimeout(() => { el.classList.remove('fl-up', 'fl-down'); tick.classList.remove('show'); }, 2200);
}
