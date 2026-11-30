import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { day, month, money, toCents, int } from '../lib/format';

export interface Point { date: string; price: number; rating: number }
interface Props { points: Point[]; newShare: number; height: number; active: number | null; onActive: (i: number | null) => void }

const PAD = { top: 12, right: 48, bottom: 26, left: 0 };

/* Price (blue, left scale on the right edge) and OpenElo (gold, its own scale) over the same matchdays.
   The dashed orange line is today's new-share price: the ceiling the curve sells at. */
export function PriceChart({ points, newShare, height, active, onActive }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, Math.floor(e.contentRect.width))));
    ro.observe(el); return () => ro.disconnect();
  }, []);

  const g = useMemo(() => {
    const w = width - PAD.left - PAD.right, h = height - PAD.top - PAD.bottom;
    const prices = points.map((p) => p.price), ratings = points.map((p) => p.rating);
    let lo = Math.min(...prices), hi = Math.max(...prices, newShare);
    const span = hi - lo || 1; lo -= span * 0.08; hi += span * 0.08;
    let rlo = Math.min(...ratings), rhi = Math.max(...ratings);
    const rspan = rhi - rlo || 10; rlo -= rspan * 0.15; rhi += rspan * 0.08;
    const x = (i: number) => PAD.left + (points.length === 1 ? w / 2 : (i / (points.length - 1)) * w);
    const y = (v: number) => PAD.top + h - ((v - lo) / (hi - lo)) * h;
    const ry = (v: number) => PAD.top + h - ((v - rlo) / (rhi - rlo)) * h;
    const line = (fy: (v: number) => number, vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${fy(v).toFixed(1)}`).join(' ');
    const price = line(y, prices);
    const area = `${price} L${x(points.length - 1).toFixed(1)} ${PAD.top + h} L${x(0).toFixed(1)} ${PAD.top + h} Z`;
    // ticks on a round step (0.1, 0.2, 0.25, 0.5, 1, ...) that fall inside the drawn range
    const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= raw) ?? raw;
    const ticks: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(Math.round(v * 100) / 100);
    // month labels at the first point of each month
    const months: { i: number; label: string }[] = [];
    points.forEach((p, i) => { const m = p.date.slice(0, 7); if (!i || m !== points[i - 1].date.slice(0, 7)) months.push({ i, label: month(p.date) }); });
    return { w, h, x, y, ry, price, area, rating: line(ry, ratings), ticks, months };
  }, [points, newShare, width, height]);

  const pick = (e: PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const t = (e.clientX - r.left) / r.width;
    onActive(Math.max(0, Math.min(points.length - 1, Math.round(t * (points.length - 1)))));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Escape') return;
    e.preventDefault();
    if (e.key === 'Escape') return onActive(null);
    const cur = active ?? points.length - 1;
    onActive(Math.max(0, Math.min(points.length - 1, cur + (e.key === 'ArrowLeft' ? -1 : 1))));
  };

  const a = active !== null ? points[active] : null;
  const first = points[0], last = points[points.length - 1];
  const tipLeft = a ? g.x(active!) : 0;
  const flip = tipLeft > width - 220;

  return (
    <div ref={box} className="relative select-none">
      <svg width={width} height={height} role="img" tabIndex={0} onKeyDown={key} onBlur={() => onActive(null)}
        aria-label={`Price from ${money(toCents(first.price))} on ${day(first.date)} to ${money(toCents(last.price))} on ${day(last.date)}; OpenElo from ${int(first.rating)} to ${int(last.rating)}. Use the arrow keys to step through matchdays.`}
        className="block overflow-visible rounded-md">
        <defs>
          <linearGradient id="price-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--up)" stopOpacity="0.20" />
            <stop offset="1" stopColor="var(--up)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {g.ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={PAD.left + g.w} y1={g.y(v)} y2={g.y(v)} stroke="var(--hairline)" />
            <text x={width - 4} y={g.y(v) + 4} textAnchor="end" fontSize="11" fill="var(--faint)">{money(toCents(v))}</text>
          </g>
        ))}
        {g.months.map((m) => (
          <text key={m.i} x={g.x(m.i)} y={height - 6} fontSize="11" fill="var(--faint)" textAnchor={m.i === 0 ? 'start' : 'middle'}>{m.label}</text>
        ))}
        <path d={g.area} fill="url(#price-fill)" />
        <line x1={PAD.left} x2={PAD.left + g.w} y1={g.y(newShare)} y2={g.y(newShare)} stroke="var(--down)" strokeWidth="1.5" strokeDasharray="5 4" opacity="0.85" />
        <path d={g.rating} fill="none" stroke="var(--rating)" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
        <path d={g.price} fill="none" stroke="var(--up)" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
        {a ? (
          <g>
            <line x1={g.x(active!)} x2={g.x(active!)} y1={PAD.top} y2={PAD.top + g.h} stroke="var(--ink)" strokeOpacity="0.3" />
            <circle cx={g.x(active!)} cy={g.ry(a.rating)} r="4.5" fill="var(--rating)" stroke="var(--surface-1)" strokeWidth="2" />
            <circle cx={g.x(active!)} cy={g.y(a.price)} r="4.5" fill="var(--up)" stroke="var(--surface-1)" strokeWidth="2" />
          </g>
        ) : (
          <circle cx={g.x(points.length - 1)} cy={g.y(last.price)} r="4" fill="var(--up)" stroke="var(--surface-1)" strokeWidth="2" />
        )}
        <rect x={PAD.left} y={0} width={g.w} height={height} fill="transparent" style={{ cursor: 'crosshair', touchAction: 'pan-y' }}
          onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => onActive(null)} />
      </svg>
      {a && (
        <div aria-hidden="true" className="pointer-events-none absolute top-3 rounded-lg border border-hairline-strong bg-surface-3 px-3 py-2 text-[13px] shadow-[var(--shadow)]"
          style={flip ? { right: width - tipLeft + 12 } : { left: tipLeft + 12 }}>
          <div className="mb-1 text-xs font-medium text-muted">{day(a.date)}</div>
          <div className="flex justify-between gap-6"><span className="text-muted">Price</span><span className="font-semibold text-up">{money(toCents(a.price))}</span></div>
          <div className="flex justify-between gap-6"><span className="text-muted">OpenElo</span><span className="font-semibold text-rating">{int(a.rating)}</span></div>
        </div>
      )}
    </div>
  );
}
