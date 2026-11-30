import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_PLAYER, getBook, getPlayer } from './lib/data';
import { money, toCents } from './lib/format';
import { useMedia, usePrefs } from './lib/prefs';
import { Palette } from './components/Palette';
import { PriceChart, type Point } from './components/PriceChart';
import { Identity, KeyFigures, Matches, OrderBook, PositionCard, PreviewBar, RatingParts, TopBar } from './components/Sections';
import { Segmented } from './components/Segmented';
import { Sheet } from './components/Sheet';
import { Ticket } from './components/Ticket';
import { ToastProvider, useToast } from './components/Toast';

type Range = '1m' | '3m' | 'season';
const RANGE: Record<Range, number> = { '1m': 5, '3m': 13, season: Infinity };
const idFromHash = () => { const h = decodeURIComponent(location.hash.slice(1)); return h && getPlayer(h) ? h : DEFAULT_PLAYER; };

function Page() {
  const prefs = usePrefs();
  const toast = useToast();
  const desktop = useMedia('(min-width: 1024px)');
  const [id, setId] = useState(idFromHash);
  const [range, setRange] = useState<Range>('season');
  const [active, setActive] = useState<number | null>(null);
  const [palette, setPalette] = useState(false);
  const [sheet, setSheet] = useState(false);

  useEffect(() => { const on = () => setId(idFromHash()); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) { e.preventDefault(); setPalette(true); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, []);

  const player = useMemo(() => getPlayer(id)!, [id]);
  const book = useMemo(() => getBook(id)!, [id]);
  const all: Point[] = useMemo(() => player.price.map((p, i) => ({ date: p.date, price: p.price, rating: player.history[i]?.rating ?? player.rating })), [player]);
  const offset = Math.max(0, all.length - RANGE[range]);
  const points = all.slice(offset);
  const open = (next: string) => { location.hash = next; setActive(null); window.scrollTo({ top: 0 }); };

  const main = (
    <div className="flex min-w-0 flex-col gap-6 lg:gap-8">
      <nav aria-label="Breadcrumb" className="hidden text-[13px] text-muted lg:block">Rankings <span aria-hidden="true" className="px-1.5 text-faint">/</span> {player.club.name} <span aria-hidden="true" className="px-1.5 text-faint">/</span> <span className="text-ink">{player.name}</span></nav>
      <Identity player={player} onCompare={() => toast("Compare isn't in this preview yet.")} />
      <KeyFigures player={player} book={book} at={active === null ? null : active + offset} />
      <section aria-labelledby="chart-title" className="panel flex flex-col gap-4 p-4 sm:p-5 lg:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
          <h2 id="chart-title" className="sr-only">Price and rating</h2>
          <ul className="m-0 flex flex-1 list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[13px] text-muted sm:gap-x-5" aria-label="Legend">
            <li className="flex items-center gap-2"><span aria-hidden="true" className="h-0.5 w-5 rounded bg-up" />Price</li>
            <li className="flex items-center gap-2"><span aria-hidden="true" className="h-0.5 w-5 rounded bg-rating" />OpenElo</li>
            <li className="flex items-center gap-2"><span aria-hidden="true" className="w-5 border-t-2 border-dashed border-down" />New shares {money(toCents(book.newShare))}</li>
          </ul>
          <Segmented size="sm" label="Time range" value={range} onChange={(r) => { setRange(r); setActive(null); }} options={[{ value: '1m', label: '1M' }, { value: '3m', label: '3M' }, { value: 'season', label: 'Season' }]} />
        </div>
        <PriceChart points={points} newShare={book.newShare} height={desktop ? 280 : 200} active={active} onActive={setActive} />
        <p className="m-0 text-[13px] text-faint">{desktop ? 'Move across the chart' : 'Touch and drag along the chart'} to see any matchday; the figures above follow. The rating moves after each match and the price follows it.</p>
      </section>
      <Matches player={player} />
      <RatingParts player={player} />
      {!desktop && <PositionCard player={player} book={book} />}
      {!desktop && <OrderBook book={book} />}
    </div>
  );

  return (
    <>
      <TopBar onSearch={() => setPalette(true)} compact={!desktop} />
      <PreviewBar {...prefs} />
      <main className="gutter mx-auto max-w-[1360px] pb-32 pt-6 lg:pb-20 lg:pt-8">
        {desktop ? (
          <div className="grid grid-cols-[minmax(0,1fr)_400px] items-start gap-10">
            {main}
            <aside aria-label="Trade" className="sticky top-24 flex flex-col gap-5">
              <section aria-labelledby="ticket-title" className="panel p-6">
                <div className="mb-5 flex items-baseline justify-between"><h2 id="ticket-title" className="text-xl font-semibold">Trade</h2><span className="text-[13px] text-muted">{player.shortName}</span></div>
                <Ticket player={player} book={book} />
              </section>
              <PositionCard player={player} book={book} />
              <OrderBook book={book} />
            </aside>
          </div>
        ) : main}
      </main>
      {!desktop && (
        <div className="chrome fixed inset-x-0 bottom-0 z-30 border-t border-hairline" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}>
          <div className="gutter flex items-center gap-3 pt-3">
            <div className="min-w-0 flex-1 leading-tight"><div className="text-base font-semibold text-ink">{money(toCents(book.price))} credits</div><div className="truncate text-xs text-muted">{player.name}</div></div>
            <button type="button" onClick={() => setSheet(true)} className="press rounded-lg bg-primary px-7 py-3 text-[15px] font-semibold text-on-primary">Trade</button>
          </div>
        </div>
      )}
      <Sheet open={sheet} onClose={() => setSheet(false)} title={`Trade ${player.name}`}>
        <Ticket player={player} book={book} onDone={() => setSheet(false)} idPrefix="sheet" />
      </Sheet>
      <Palette open={palette} onClose={() => setPalette(false)} onPick={open} />
    </>
  );
}

export default function App() { return <ToastProvider><Page /></ToastProvider>; }
