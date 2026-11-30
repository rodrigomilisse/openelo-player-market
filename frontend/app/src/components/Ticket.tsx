import { useMemo, useState } from 'react';
import { quoteBuy, quoteSell, type Player, type Book } from '../lib/data';
import { money, toCents, shares as fmtShares, int } from '../lib/format';
import { buy, sell, useWallet } from '../lib/wallet';
import { HoldButton } from './HoldButton';
import { Segmented } from './Segmented';
import { useToast } from './Toast';

type Side = 'buy' | 'sell';

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'rating' | 'down' }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-sm">
      <span className={strong ? 'text-ink' : 'text-muted'}>{label}</span>
      <span className={`${strong ? 'font-semibold' : 'font-medium'} ${tone === 'rating' ? 'text-rating' : tone === 'down' ? 'text-down' : 'text-ink'}`}>{value}</span>
    </div>
  );
}

/* Buy by amount (cheapest fans first, then new shares) or sell by shares (highest buyers first). */
export function Ticket({ player, book, onDone, idPrefix = 'tk' }: { player: Player; book: Book; onDone?: () => void; idPrefix?: string }) {
  const wallet = useWallet();
  const toast = useToast();
  const held = wallet.positions[player.id]?.shares ?? 0;
  const [side, setSide] = useState<Side>('buy');
  const [amount, setAmount] = useState('100.00');
  const [count, setCount] = useState('1');

  const credits = Number.parseFloat(amount.replace(/,/g, ''));
  const n = Number.parseInt(count, 10);
  const balance = wallet.cents;

  const q = useMemo(() => {
    if (side === 'buy') return Number.isFinite(credits) && credits > 0 ? quoteBuy(player.id, credits) : null;
    return Number.isFinite(n) && n > 0 ? quoteSell(player.id, Math.min(n, held)) : null;
  }, [side, credits, n, held, player.id]);

  let error = '';
  if (side === 'buy') {
    if (!Number.isFinite(credits) || credits <= 0) error = 'Enter an amount of credits to spend.';
    else if (toCents(credits) > balance) error = `That is more than your ${money(balance)} credits. Lower the amount or choose Max.`;
    else if (q && q.shares === 0) error = `That buys less than one share. Shares start at ${money(toCents(book.asks[0]?.price ?? book.newShare))}.`;
  } else if (held === 0) error = `You don't hold any shares in ${player.shortName} yet.`;
  else if (!Number.isFinite(n) || n <= 0) error = 'Enter how many shares to sell.';
  else if (n > held) error = `You hold ${fmtShares(held)}. Lower the number or choose All.`;

  const fans = q?.fills.filter((f) => f.from === 'fans') ?? [];
  const fanShares = fans.reduce((s, f) => s + f.shares, 0);
  const fanAvg = fanShares ? fans.reduce((s, f) => s + f.shares * f.price, 0) / fanShares : 0;
  const minted = q?.fills.find((f) => f.from === 'new');

  const confirm = () => {
    if (!q || error) return;
    if (q.side === 'buy') {
      buy(player.id, q.shares, toCents(q.spent));
      toast(`Bought ${fmtShares(q.shares)} of ${player.name} for ${money(toCents(q.spent))} credits.`, 'ok');
    } else {
      sell(player.id, q.shares, toCents(q.received));
      toast(`Sold ${fmtShares(q.shares)} of ${player.name} for ${money(toCents(q.received))} credits.`, 'ok');
    }
    onDone?.();
  };

  const quick = side === 'buy'
    ? [['50', '50.00'], ['100', '100.00'], ['250', '250.00'], ['Max', money(balance).replace(/,/g, '')]]
    : [['1', '1'], ['5', '5'], ['10', '10'], ['All', String(held)]];
  const current = side === 'buy' ? amount : count;

  return (
    <div className="flex flex-col gap-5">
      <Segmented label="Buy or sell" value={side} onChange={setSide} full options={[{ value: 'buy', label: 'Buy' }, { value: 'sell', label: 'Sell' }]} />

      <div className="flex flex-col gap-2">
        <label htmlFor={`${idPrefix}-amount`} className="text-[13px] text-muted">{side === 'buy' ? 'Amount to spend' : `Shares to sell, you hold ${int(held)}`}</label>
        <div className={`flex items-baseline gap-2 rounded-lg border-[1.5px] bg-surface-2 px-4 py-3 transition-colors focus-within:border-primary ${error && current ? 'border-down' : 'border-hairline-strong'}`}>
          <input id={`${idPrefix}-amount`} inputMode={side === 'buy' ? 'decimal' : 'numeric'} autoComplete="off"
            value={current} onChange={(e) => (side === 'buy' ? setAmount(e.target.value.replace(/[^\d.,]/g, '')) : setCount(e.target.value.replace(/\D/g, '')))}
            aria-invalid={!!error} aria-describedby={`${idPrefix}-error`}
            className="w-full min-w-0 bg-transparent text-2xl font-medium tracking-tight text-ink outline-none" />
          <span className="text-sm text-muted">{side === 'buy' ? 'credits' : 'shares'}</span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {quick.map(([label, v]) => (
            <button key={label} type="button" onClick={() => (side === 'buy' ? setAmount(v) : setCount(v))}
              className={`press rounded-lg border py-1.5 text-[13px] font-medium ${current === v ? 'border-hairline-strong bg-surface-3 text-ink' : 'border-hairline text-muted hover:text-ink'}`}>{label}</button>
          ))}
        </div>
      </div>

      <div className="well quote-box flex flex-col gap-2.5 border-t border-hairline pt-4">
        {q && !error ? (q.side === 'buy' ? (
          <>
            {fanShares > 0 && <Row label="From fans selling" value={`${fmtShares(fanShares)} at ${money(toCents(fanAvg))}`} />}
            {minted && <Row label="New shares" value={`${int(minted.shares)} at ${money(toCents(minted.price))}`} />}
            <Row label="Fees, included" value={money(toCents(q.fees))} />
            <Row label="Average price" value={money(toCents(q.average))} />
            <Row label="You pay" value={money(toCents(q.spent))} />
            <Row label="You get" value={fmtShares(q.shares)} strong />
            <Row label="Adds to your daily payout" value={`+${money(toCents(q.payoutDay))}`} tone="rating" />
          </>
        ) : (
          <>
            <Row label="To fans buying" value={`${fmtShares(q.shares)} at ${money(toCents(q.fills[0]?.price ?? 0))}${q.fills.length > 1 ? ' and below' : ''}`} />
            <Row label="Fees, taken" value={money(toCents(q.fees))} />
            <Row label="You receive" value={money(toCents(q.received))} strong />
            <Row label="Daily payout you give up" value={`−${money(toCents(q.payoutDay))}`} tone="down" />
          </>
        )) : (
          <p id={`${idPrefix}-error`} role={current ? 'alert' : undefined} className="m-0 text-sm text-muted">{error || 'Enter an amount to see the price.'}</p>
        )}
      </div>

      <HoldButton onConfirm={confirm} disabled={!q || !!error}>
        {q && !error ? `Hold to ${side} ${fmtShares(q.shares)}` : side === 'buy' ? 'Hold to buy' : 'Hold to sell'}
      </HoldButton>
      <p className="m-0 text-xs leading-[18px] text-faint">Play credits only. A share&rsquo;s price is set by fans and the public curve. It is not a claim on any real transfer fee.</p>
    </div>
  );
}
