import NumberFlow from '@number-flow/react';
import { useState } from 'react';
import type { Book, Player } from '../lib/data';
import { arrow, day, dayYear, int, money, MINUS, shares as fmtShares, signedInt, signedMoney, toCents, tone } from '../lib/format';
import type { Surface, Theme } from '../lib/prefs';
import { reset, useWallet } from '../lib/wallet';
import { Segmented } from './Segmented';
import { useToast } from './Toast';

const NF = { minimumFractionDigits: 2, maximumFractionDigits: 2 } as const;
const toneClass = { up: 'text-up', down: 'text-down', flat: 'text-muted' } as const;
const softClass = { up: 'bg-up-soft text-up', down: 'bg-down-soft text-down', flat: 'bg-surface-3 text-muted' } as const;

export function Chip({ value, children }: { value: number; children: string }) {
  return <span className={`inline-flex rounded-md px-2 py-0.5 text-[13px] font-semibold ${softClass[tone(value)]}`}>{children}</span>;
}

/* ---------- Top bar ---------- */
const Icon = {
  search: <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>,
  sun: <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>,
  moon: <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" /></svg>,
};

export function TopBar({ onSearch, compact }: { onSearch: () => void; compact: boolean }) {
  const wallet = useWallet();
  const toast = useToast();
  const soon = (what: string) => toast(`${what} isn't in this preview yet. It comes after the player page is signed off.`);
  return (
    <header className="chrome sticky z-30 border-b border-hairline" style={{ top: 'env(safe-area-inset-top, 0px)' }}>
      <div className="gutter mx-auto flex h-16 max-w-[1360px] items-center gap-6">
        <a href="#tiago-mendonca" className="text-lg font-semibold tracking-tight text-ink no-underline">OpenElo</a>
        {!compact && (
          <nav aria-label="Main" className="flex gap-1">
            {['This week', 'Rankings', 'Portfolio'].map((l) => (
              <button key={l} type="button" onClick={() => soon(l)} aria-current={l === 'Rankings' ? 'page' : undefined}
                className={`press rounded-lg px-3 py-2 text-sm font-medium ${l === 'Rankings' ? 'bg-surface-3 text-ink' : 'text-muted hover:text-ink'}`}>{l}</button>
            ))}
          </nav>
        )}
        <div className="flex-1" />
        {compact ? (
          <button type="button" onClick={onSearch} aria-label="Search players" className="press grid size-10 place-items-center rounded-lg text-ink">{Icon.search}</button>
        ) : (
          <button type="button" onClick={onSearch} className="press flex h-9 w-72 items-center gap-2 rounded-lg border border-hairline bg-surface-2 pl-3 pr-2 text-sm text-faint hover:text-muted">
            {Icon.search}<span className="flex-1 text-left">Search players</span>
            <kbd className="rounded bg-surface-3 px-1.5 py-0.5 font-sans text-xs font-medium text-muted">{'⌘'}K</kbd>
          </button>
        )}
        <div className="text-right leading-tight">
          <div className="text-sm font-semibold text-ink"><NumberFlow value={wallet.cents / 100} format={NF} locales="en-GB" /></div>
          <div className="text-xs text-faint">Play credits</div>
        </div>
      </div>
    </header>
  );
}

/* ---------- Preview controls (not part of the product) ---------- */
export function PreviewBar({ theme, setTheme, surface, setSurface }: { theme: Theme; setTheme: (t: Theme) => void; surface: Surface; setSurface: (s: Surface) => void }) {
  const toast = useToast();
  const controls = <PreviewControls theme={theme} setTheme={setTheme} surface={surface} setSurface={setSurface} onReset={() => { reset(); toast('Play credits reset to 1,000.00.'); }} />;
  return (
    <div className="border-b border-hairline bg-surface-1">
      <div className="gutter mx-auto flex max-w-[1360px] flex-wrap items-center gap-x-6 gap-y-2 py-2.5 text-[13px]">
        <p className="m-0 min-w-0 flex-1 basis-60 text-muted"><strong className="font-semibold text-down">Mock data.</strong> Every player and price here is fictional. Trading uses play credits kept in this browser.</p>
        <details className="group lg:hidden">
          <summary className="cursor-pointer list-none rounded-md px-2 py-1 font-medium text-muted hover:text-ink">Preview settings</summary>
          <div className="flex flex-wrap items-center gap-3 pt-2">{controls}</div>
        </details>
        <div className="hidden flex-wrap items-center gap-4 lg:flex">{controls}</div>
      </div>
    </div>
  );
}
function PreviewControls({ theme, setTheme, surface, setSurface, onReset }: { theme: Theme; setTheme: (t: Theme) => void; surface: Surface; setSurface: (s: Surface) => void; onReset: () => void }) {
  return (
        <>
          <span className="flex items-center gap-2 text-faint">Finish <Segmented size="sm" label="Panel finish" value={surface} onChange={setSurface} options={[{ value: 'solid', label: 'Solid' }, { value: 'glass', label: 'Glass' }]} /></span>
          <span className="flex items-center gap-2 text-faint">Theme <Segmented size="sm" label="Theme" value={theme} onChange={setTheme} options={[{ value: 'system', label: 'Auto' }, { value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} /></span>
          <button type="button" className="press rounded-md px-2 py-1 text-muted underline-offset-2 hover:text-ink hover:underline" onClick={onReset}>Reset credits</button>
        </>
  );
}

/* ---------- Identity ---------- */
export function Identity({ player, onCompare }: { player: Player; onCompare: () => void }) {
  const initials = player.name.split(' ').map((w) => w[0]).slice(0, 2).join('');
  return (
    <div className="flex flex-wrap items-center gap-4 sm:gap-5">
      <div aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full border border-hairline-strong bg-surface-3 text-base font-semibold text-muted sm:size-16 sm:text-xl">{initials}</div>
      <div className="min-w-0 flex-1">
        <h1 className="text-[26px] font-semibold leading-tight sm:text-[40px]">{player.name}</h1>
        <p className="m-0 mt-1 text-sm text-muted sm:text-[15px]">{player.club.name}, {player.position.toLowerCase()}, {player.age}, {player.nation}</p>
      </div>
      <button type="button" onClick={onCompare} className="press hidden rounded-lg border border-hairline-strong bg-surface-2 px-4 py-2.5 text-sm font-semibold text-ink sm:block">Compare</button>
    </div>
  );
}

/* ---------- Key figures: scrubbing the chart drives these ---------- */
export function KeyFigures({ player, book, at }: { player: Player; book: Book; at: number | null }) {
  const live = at === null;
  const i = at ?? player.price.length - 1;
  const price = player.price[i].price;
  const rating = player.history[i].rating;
  const prev = player.price[Math.max(0, i - 1)].price;
  const weekCents = toCents(price) - toCents(prev);
  const ratingChange = live ? player.change.season : rating - player.history[0].rating;
  return (
    <section aria-label="Key figures" className="panel key-figures grid grid-cols-2 overflow-hidden lg:flex">
      <div className="well col-span-2 flex flex-col gap-1.5 border-b border-hairline px-5 py-4 lg:flex-[1.4] lg:border-b-0 lg:px-6 lg:py-5">
        <span className="text-[13px] text-muted">{live ? 'Price per share' : `Price on ${dayYear(player.price[i].date)}`}</span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-[44px] font-medium leading-none tracking-[-0.03em] text-ink"><NumberFlow value={price} format={NF} locales="en-GB" /></span>
          <span className="text-sm text-muted">credits</span>
        </span>
        <span className={`text-[13px] font-medium ${toneClass[tone(weekCents)]}`}>{arrow(weekCents)} {signedMoney(weekCents)} {live ? 'this week' : 'that week'}</span>
      </div>
      <span className="divider hidden w-px bg-hairline lg:block" />
      <Figure label="OpenElo" value={<NumberFlow value={rating} locales="en-GB" />} valueClass="text-rating" sub={`${arrow(ratingChange)} ${signedInt(ratingChange)} this season`} subClass={toneClass[tone(ratingChange)]} />
      <span className="divider hidden w-px bg-hairline lg:block" />
      <Figure label="Pays per share" value={book.payoutDay.toFixed(4)} sub={"credits a day, at today\u2019s rating"} />
      <span className="divider hidden w-px bg-hairline lg:block" />
      <Figure label="World rank" value={`#${int(player.rank.world)}`} sub={`of ${int(player.rank.worldOf)} players`} hideOnPhone />
    </section>
  );
}
function Figure({ label, value, valueClass = 'text-ink', sub, subClass = 'text-muted', hideOnPhone }: { label: string; value: React.ReactNode; valueClass?: string; sub: string; subClass?: string; hideOnPhone?: boolean }) {
  return (
    <div className={`well flex flex-1 flex-col gap-1.5 px-5 py-4 lg:px-6 lg:py-5 ${hideOnPhone ? 'hidden lg:flex' : ''}`}>
      <span className="text-[13px] text-muted">{label}</span>
      <span className={`text-[26px] font-medium leading-none tracking-[-0.02em] ${valueClass}`}>{value}</span>
      <span className={`text-[13px] font-medium ${subClass}`}>{sub}</span>
    </div>
  );
}

/* ---------- What moved him ---------- */
export function Matches({ player }: { player: Player }) {
  const [all, setAll] = useState(false);
  const list = [...player.matches].reverse().filter((m) => m.minutes > 0 || m.change !== 0);
  const shown = all ? list : list.slice(0, 5);
  return (
    <section aria-labelledby="moved-title" className="panel overflow-hidden">
      <div className="flex items-center justify-between px-5 pb-3 pt-5 lg:px-6">
        <h2 id="moved-title" className="text-lg font-semibold sm:text-xl">What moved him</h2>
        <button type="button" onClick={() => setAll((v) => !v)} className="press rounded-md px-2 py-1 text-sm font-medium text-muted hover:text-ink">{all ? 'Show fewer' : `All ${list.length} matches`}</button>
      </div>
      <ul className="m-0 list-none p-0">
        {shown.map((m) => {
          const bits = [m.minutes ? `${m.minutes} min` : 'unused', m.goals ? `${m.goals} goal${m.goals > 1 ? 's' : ''}` : '', m.assists ? `${m.assists} assist${m.assists > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ');
          return (
            <li key={m.date} className="flex items-center gap-4 border-t border-hairline px-5 py-3.5 lg:px-6">
              <span className="hidden w-16 shrink-0 text-sm text-muted sm:block">{day(m.date)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{m.goalsFor}{'–'}{m.goalsAgainst} {m.home ? 'vs' : 'at'} {m.opponent}</span>
                <span className="block text-[13px] text-faint"><span className="sm:hidden">{day(m.date)}, </span>{bits}</span>
              </span>
              <Chip value={m.change}>{m.change === 0 ? '0' : signedInt(m.change)}</Chip>
              <span className="w-12 text-right text-sm font-medium text-rating">{int(m.rating)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ---------- How the rating adds up ---------- */
export function RatingParts({ player }: { player: Player }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section aria-labelledby="parts-title" className="panel p-5 lg:p-6">
      <h2 id="parts-title" className="text-lg font-semibold sm:text-xl">How his rating adds up</h2>
      <p className="m-0 mt-1 text-sm text-muted">Anyone can check this number from public results. Select a part to see where it comes from.</p>
      <div className="mt-4 flex flex-wrap items-stretch gap-2">
        {player.parts.map((p, i) => {
          const v = Math.round(p.value);
          return (
            <button key={p.key} type="button" aria-expanded={open === p.key} onClick={() => setOpen(open === p.key ? null : p.key)}
              className={`press hover-lift flex min-w-[120px] flex-1 flex-col gap-1 rounded-lg border px-3.5 py-3 text-left ${open === p.key ? 'border-hairline-strong bg-surface-3' : 'border-hairline bg-surface-2'}`}>
              <span className="text-xl font-medium tracking-tight text-ink">{i === 0 ? int(v) : v === 0 ? '0' : v > 0 ? `+${int(v)}` : `${MINUS}${int(-v)}`}</span>
              <span className="text-[13px] text-muted">{p.label}</span>
            </button>
          );
        })}
        <div className="flex min-w-[120px] flex-1 flex-col gap-1 rounded-lg bg-rating-soft px-3.5 py-3">
          <span className="text-xl font-semibold tracking-tight text-rating">= {int(player.rating)}</span>
          <span className="text-[13px] text-muted">OpenElo</span>
        </div>
      </div>
      {open && <p className="m-0 mt-3 rounded-lg bg-surface-2 px-4 py-3 text-sm text-muted">{player.parts.find((p) => p.key === open)?.explain}</p>}
    </section>
  );
}

/* ---------- Order book ---------- */
export function OrderBook({ book }: { book: Book }) {
  const asks = book.asks.slice(0, 4).reverse();
  const bids = book.bids.slice(0, 4);
  const max = Math.max(...asks.map((a) => a.shares), ...bids.map((b) => b.shares));
  const spread = toCents(book.asks[0]?.price ?? book.newShare) - toCents(book.bids[0]?.price ?? 0);
  const row = (price: number, n: number | null, kind: 'ask' | 'bid' | 'new') => (
    <li key={`${kind}${price}`} className="relative flex items-center justify-between rounded px-2.5 py-1.5 text-[13px]">
      <span aria-hidden="true" className={`absolute inset-y-0 rounded ${kind === 'bid' ? 'left-0 bg-up-soft' : kind === 'ask' ? 'right-0 bg-down-soft' : 'inset-x-0 bg-rating-soft'}`} style={kind === 'new' ? undefined : { width: `${Math.max(4, ((n ?? 0) / max) * 100)}%` }} />
      <span className={`relative font-medium ${kind === 'bid' ? 'text-up' : kind === 'ask' ? 'text-down' : 'text-rating'}`}>{money(toCents(price))}{kind === 'new' && <span className="ml-2 font-normal text-muted">new shares</span>}</span>
      <span className="relative text-muted">{n === null ? 'any amount' : int(n)}</span>
    </li>
  );
  return (
    <section aria-labelledby="book-title" className="panel p-5">
      <div className="mb-2 flex items-baseline justify-between"><h2 id="book-title" className="text-base font-semibold">Order book</h2><span className="text-xs text-faint">Shares</span></div>
      <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label="Sellers, highest first">
        {row(book.newShare, null, 'new')}
        {asks.map((a) => row(a.price, a.shares, 'ask'))}
      </ul>
      <p className="m-0 px-2.5 py-2 text-xs text-faint">Last {money(toCents(book.price))}, spread {money(spread)}</p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label="Buyers, highest first">{bids.map((b) => row(b.price, b.shares, 'bid'))}</ul>
    </section>
  );
}

/* ---------- Your position ---------- */
export function PositionCard({ player, book }: { player: Player; book: Book }) {
  const pos = useWallet().positions[player.id];
  if (!pos || pos.shares === 0) return null;
  const value = pos.shares * toCents(book.price);
  const gain = value - pos.costCents;
  return (
    <section aria-labelledby="pos-title" className="panel p-5">
      <h2 id="pos-title" className="mb-3 text-base font-semibold">Your position</h2>
      <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <div><dt className="text-muted">You hold</dt><dd className="m-0 font-semibold text-ink">{fmtShares(pos.shares)}</dd></div>
        <div><dt className="text-muted">Worth now</dt><dd className="m-0 font-semibold text-ink">{money(value)}</dd></div>
        <div><dt className="text-muted">Price gain</dt><dd className={`m-0 font-semibold ${toneClass[tone(gain)]}`}>{signedMoney(gain)}</dd></div>
        <div><dt className="text-muted">Pays you a day</dt><dd className="m-0 font-semibold text-rating">{money(toCents(pos.shares * book.payoutDay))}</dd></div>
      </dl>
    </section>
  );
}
