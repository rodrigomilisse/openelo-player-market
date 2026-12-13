import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { day } from '../lib/format';

export interface Series { values: number[]; color: string; name: string; dashed?: boolean }
interface Props { dates: string[]; series: Series[]; height: number; fmt: (v: number) => string; ceiling?: { value: number; label: string }; moves?: { date: string; from: string; to: string }[]; active?: number | null; onActive?: (i: number | null) => void; label: string; ticks?: number; area?: boolean }

function niceTicks(lo: number, hi: number, n: number) {
  const raw = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= raw) ?? raw;
  const out: number[] = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(4)); return out;
}
const PAD_R = 56;

/* One y-scale per chart (never two). Several series only when they share the unit. Scrub with pointer or arrow keys. */
export function Chart({ dates, series, height, fmt, ceiling, moves = [], active = null, onActive, label, ticks = 4, area = true }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useLayoutEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(Math.max(240, e.contentRect.width))); ro.observe(el); return () => ro.disconnect(); }, []);
  const n = dates.length;
  const g = useMemo(() => {
    const all = series.flatMap((s) => s.values).concat(ceiling ? [ceiling.value] : []);
    let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * 0.12 || 1; lo -= pad; hi += pad * 0.6;
    const pw = w - PAD_R, x = (i: number) => (n === 1 ? pw / 2 : (i / (n - 1)) * pw), top = moves.length ? 24 : 6, y = (v: number) => top + (height - top - 6) * (1 - (v - lo) / (hi - lo));
    const path = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
    // club changes: one vertical step at the date, so the line stays unbroken but rises or falls sharply
    const moved = moves.map((m) => ({ ...m, i: dates.indexOf(m.date) })).filter((m) => m.i > 0);
    const steps = new Set(moved.map((m) => m.i));
    const stepped = (vals: number[]) => vals.map((v, i) => `${steps.has(i) ? `L${x(i).toFixed(1)} ${y(vals[i - 1]).toFixed(1)}` : ''}${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
    const ends = series.map((s) => y(s.values[n - 1]));
    const tk = niceTicks(lo, hi, ticks).filter((t) => ends.every((e) => Math.abs(y(t) - e) > 18) && (!ceiling || Math.abs(y(t) - y(ceiling.value)) > 18));
    const months: { i: number; m: string }[] = []; dates.forEach((d, i) => { if (!i || d.slice(0, 7) !== dates[i - 1].slice(0, 7)) months.push({ i, m: new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z')) }); });
    return { pw, x, y, path, stepped, moved, tk, months };
  }, [series, w, height, n, ceiling, ticks, dates, moves]);
  const pick = (e: PointerEvent) => { if (!onActive) return; const r = (e.currentTarget as Element).getBoundingClientRect(); onActive(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / g.pw) * (n - 1))))); };
  const key = (e: KeyboardEvent) => { if (!onActive || !['ArrowLeft', 'ArrowRight', 'Escape'].includes(e.key)) return; e.preventDefault(); if (e.key === 'Escape') return onActive(null); const c = active ?? n - 1; onActive(Math.max(0, Math.min(n - 1, c + (e.key === 'ArrowLeft' ? -1 : 1)))); };
  const k = active;
  return (
    <div ref={box} className="chart" style={{ height: height + 22 }}>
      <svg width={w} height={height + 22} role="img" aria-label={label} tabIndex={onActive ? 0 : -1} onKeyDown={key} onBlur={() => onActive?.(null)}>
        {g.tk.map((t) => <g key={t}><line x1={0} x2={g.pw} y1={g.y(t)} y2={g.y(t)} className="grid" /><text x={w - 2} y={g.y(t) + 4} textAnchor="end" className="axis">{fmt(t)}</text></g>)}
        {g.months.map((m) => <text key={m.i} x={g.x(m.i)} y={height + 18} className="axis" textAnchor={m.i === 0 ? 'start' : 'middle'}>{m.m}</text>)}
        {area && series[0] && <path d={`${g.path(series[0].values)}L${g.x(n - 1)} ${height}L0 ${height}Z`} fill={series[0].color} opacity={0.1} />}
        {ceiling && <><line x1={0} x2={g.pw} y1={g.y(ceiling.value)} y2={g.y(ceiling.value)} stroke="var(--down)" strokeWidth={1.5} strokeDasharray="5 4" /><text x={w - 2} y={g.y(ceiling.value) + 4} textAnchor="end" className="axis strong" fill="var(--down)">{ceiling.label}</text></>}
        {g.moved.map((m) => <g key={m.date} className="move"><line x1={g.x(m.i)} x2={g.x(m.i)} y1={18} y2={height} className="cross" strokeDasharray="2 4" /><text x={g.x(m.i) - 6} y={12} textAnchor="end" className="axis strong">{m.from}</text><text x={g.x(m.i) + 6} y={12} textAnchor="start" className="axis strong">{m.to}</text></g>)}
        {series.map((s) => <path key={s.name} d={g.stepped(s.values)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? '5 4' : undefined} />)}
        {series.map((s) => <text key={s.name + 'e'} x={w - 2} y={g.y(s.values[n - 1]) + 4} textAnchor="end" className="axis strong" fill={s.color}>{fmt(s.values[n - 1])}</text>)}
        {k !== null && <line x1={g.x(k)} x2={g.x(k)} y1={0} y2={height} className="cross" />}
        {series.map((s) => <circle key={s.name + 'd'} cx={g.x(k ?? n - 1)} cy={g.y(s.values[k ?? n - 1])} r={4.5} fill={s.color} className="dot" />)}
        {onActive && <rect x={0} y={0} width={g.pw} height={height} fill="transparent" style={{ cursor: 'crosshair', touchAction: 'pan-y' }} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => onActive(null)} />}
      </svg>
      {k !== null && series.length > 1 && (
        <div className="tip" style={g.x(k) > g.pw - 180 ? { right: w - g.x(k) + 10 } : { left: g.x(k) + 10 }} aria-hidden="true">
          <b>{day(dates[k])}</b>{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name} {fmt(s.values[k])}</span>)}
        </div>
      )}
    </div>
  );
}
