import { useEffect, useMemo, useState } from 'react';
import { Back } from '../components/Back';
import { Chart } from '../components/Chart';
import { Live } from '../components/Live';
import { Badge, Change, Crest, HoldButton, Segmented, Sheet, useToast } from '../components/ui';
import { getBook, getClubs, getPlayer, getPool, getQuote, marketIsReal, marketOf, refreshData } from '../lib/data';
import { credits, day, dayYear, int, MINUS, ordinal, shares as fmtShares, signedCredits, signedInt, toCents, money } from '../lib/format';
import { useMedia } from '../lib/prefs';
import { href } from '../lib/router';
import { checkOrders, placeOrder, recordTrade, toggleWatch, useWallet } from '../lib/store';

/* A simulated live price: small moves around the last trade, so the rolling figures can be seen working. */
export function useLivePrice(base: number) {
  const [p, setP] = useState(base);
  useEffect(() => { setP(base); const t = setInterval(() => setP((v) => { const step = [0.01, 0.02, 0.03][Math.floor(Math.random() * 3)] * (Math.random() < 0.5 ? -1 : 1); return Math.round(Math.min(base * 1.04, Math.max(base * 0.96, v + step)) * 100) / 100; }), 4200); return () => clearInterval(t); }, [base]);
  return p;
}

const signedPart = (v: number) => (v > 0 ? `+${int(v)}` : v < 0 ? `${MINUS}${int(-v)}` : '0');

function Waterfall({ parts, rating }: { parts: any[]; rating: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const lo = Math.floor((Math.min(parts[0].value, rating) - 60) / 100) * 100, hi = Math.ceil((Math.max(rating, parts[0].value) + 40) / 100) * 100;
  const sx = (v: number) => ((v - lo) / (hi - lo)) * 100;
  let run = parts[0].value;
  return (
    <div className="wf">
      {parts.map((p, i) => {
        const a = i === 0 ? lo : run, b = i === 0 ? p.value : run + p.value; if (i) run = b; const v = Math.round(p.value);
        return (
          <div key={p.key}>
            <button type="button" className="r" aria-expanded={open === p.key} onClick={() => setOpen(open === p.key ? null : p.key)}>
              <span className="n">{p.label}</span>
              <span className="track">{(i === 0 || v !== 0) && <i style={{ left: `${sx(Math.min(a, b))}%`, width: `${Math.max(0.6, Math.abs(sx(b) - sx(a)))}%`, background: i === 0 ? 'var(--well)' : v > 0 ? 'var(--rating)' : 'var(--down)', opacity: i === 0 ? 1 : 0.85 }} />}</span>
              <span className="v">{i === 0 ? int(v) : signedPart(v)}</span>
            </button>
            {open === p.key && <p className="explain">{p.explain}</p>}
          </div>
        );
      })}
      <div className="r total"><span className="n">OpenElo</span><span className="track"><i style={{ left: 0, width: `${sx(rating)}%`, background: 'var(--rating-soft)' }} /><i style={{ left: `calc(${sx(rating)}% - 2px)`, width: 2, background: 'var(--rating)' }} /></span><span className="v rating">{int(rating)}</span></div>
      <div className="scale" aria-hidden="true"><span /><span><span>{int(lo)}</span><span>{int((lo + hi) / 2)}</span><span>{int(hi)}</span></span><span /></div>
      <p className="tiny faint">Select a part to see where it comes from. Anyone can check every number from public results.</p>
    </div>
  );
}

function IfHeMoved({ p }: { p: any }) {
  const clubs = useMemo(() => getClubs().filter((c: any) => c.id !== p.club.id), [p.club.id]);
  const rumoured = clubs.filter((c: any) => p.rumours?.includes(c.id));
  const [clubId, setClub] = useState((rumoured[0] ?? clubs[0]).id);
  const [role, setRole] = useState<'same' | 'rotation' | 'bench'>('same');
  const parts = Object.fromEntries(p.parts.map((x: any) => [x.key, x.value]));
  const sel = { same: parts.selection, rotation: Math.min(parts.selection, -110), bench: Math.min(parts.selection, -230) }[role];
  const club = clubs.find((c: any) => c.id === clubId)!;
  const rest = parts.goals + parts.national + parts.absence, projected = club.rating + sel + rest, change = projected - p.rating;
  const byLeague: Record<string, any[]> = {}; clubs.forEach((c: any) => (byLeague[c.league.name] ||= []).push(c));
  return (
    <section className="section" aria-labelledby="move-t">
      <h3 id="move-t">If he moved</h3>
      <p className="small muted">His club’s part would change to the new club’s rating. Choose how often he’d play there. This is a projection, not a forecast.</p>
      <div className="filters">
        <label className="sr" htmlFor="move-club">Club</label>
        <select id="move-club" value={clubId} onChange={(e) => setClub(e.target.value)}>
          {rumoured.length > 0 && <optgroup label="Linked with him">{rumoured.map((c: any) => <option key={c.id} value={c.id}>{c.name} ({int(c.rating)})</option>)}</optgroup>}
          {Object.entries(byLeague).map(([l, list]) => <optgroup key={l} label={l}>{list.map((c) => <option key={c.id} value={c.id}>{c.name} ({int(c.rating)})</option>)}</optgroup>)}
        </select>
        <Segmented label="How often he would play" value={role} onChange={setRole} options={[{ value: 'same', label: 'As now' }, { value: 'rotation', label: 'Rotation' }, { value: 'bench', label: 'Bench' }]} />
      </div>
      <p className="small">{int(club.rating)} {club.name} {signedPart(sel)} playing time {signedPart(rest)} the rest = <b className="rating">{int(projected)}</b>, <Change v={change} fmt={signedInt} /> from today, {club.rating > p.club.rating ? 'a step up' : 'a step down'} from {p.club.name}.</p>
    </section>
  );
}

function Ticket({ p, book, price, onDone }: { p: any; book: any; price: number; onDone?: () => void }) {
  const w = useWallet(); const toast = useToast();
  const held = w.positions[p.id]?.shares ?? 0;
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [kind, setKind] = useState<'now' | 'limit'>('now');
  const [amount, setAmount] = useState('100.00');
  const [count, setCount] = useState('5');
  const [limit, setLimit] = useState(money(toCents(price - 0.05)));
  const creditsIn = Number.parseFloat(amount.replace(/,/g, '')), n = Number.parseInt(count, 10), lim = Number.parseFloat(limit);
  const [q, setQ] = useState<any>(null);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      const want = kind === 'limit' ? null : side === 'buy' ? (creditsIn > 0 ? getQuote(p.id, 'buy', creditsIn) : null) : (n > 0 ? getQuote(p.id, 'sell', Math.min(n, held)) : null);
      Promise.resolve(want).then((r) => { if (live) setQ(r); }).catch(() => { if (live) setQ(null); });
    }, 150);
    return () => { live = false; clearTimeout(t); };
  }, [kind, side, creditsIn, n, held, p.id]);
  let err = '';
  if (kind === 'now' && side === 'buy') { if (!(creditsIn > 0)) err = 'Enter how many credits to spend.'; else if (toCents(creditsIn) > w.cents) err = `That’s more than your ${credits(w.cents / 100)} credits. Lower the amount or choose Max.`; else if (q && q.shares === 0) err = `That buys less than one share. The cheapest is ${credits(book.asks[0]?.price ?? book.newShare)}.`; }
  if (side === 'sell' && held === 0) err = `You don’t hold any shares in ${p.shortName} yet.`;
  else if ((kind === 'limit' || side === 'sell') && !(n > 0)) err = 'Enter how many shares.';
  else if (side === 'sell' && n > held) err = `You hold ${fmtShares(held)}. Lower the number or choose All.`;
  if (kind === 'limit' && !err && !(lim > 0)) err = 'Enter the price you’re willing to pay or accept.';
  if (kind === 'limit' && !err && side === 'buy' && toCents(lim * n * 1.05) > w.cents) err = 'That order could cost more than your credits.';
  const fans = q?.fills.filter((f: any) => f.from === 'fans') ?? [], fanN = fans.reduce((s: number, f: any) => s + f.shares, 0), fanAvg = fanN ? fans.reduce((s: number, f: any) => s + f.shares * f.price, 0) / fanN : 0, minted = q?.fills.find((f: any) => f.from === 'new');
  const confirm = async () => {
    if (err) return;
    try {
    if (kind === 'limit') { const filled = await placeOrder({ playerId: p.id, name: p.name, side, shares: n, limit: lim }); toast(filled.length ? `Your order filled at ${credits(filled[0].price)}.` : `Order placed: ${side} ${fmtShares(n)} at ${credits(lim)} or ${side === 'buy' ? 'less' : 'more'}. It waits in Portfolio until it fills.`); await refreshData(); onDone?.(); return; }
    if (!q) return;
    if (q.side === 'buy') { await recordTrade(p.id, p.name, q); toast(`Bought ${fmtShares(q.shares)} of ${p.name} for ${credits(q.spent)} credits.`); }
    else { await recordTrade(p.id, p.name, q); toast(`Sold ${fmtShares(q.shares)} of ${p.name} for ${credits(q.received)} credits.`); }
    await checkOrders(); await refreshData(); onDone?.();
    } catch { toast('That did not go through. Nothing was changed; check your credits and try again.'); }
  };
  const quick = side === 'buy' && kind === 'now' ? [['50', '50.00'], ['100', '100.00'], ['250', '250.00'], ['Max', money(w.cents).replace(/,/g, '')]] : [['1', '1'], ['5', '5'], ['10', '10'], [side === 'sell' ? 'All' : '25', side === 'sell' ? String(held) : '25']];
  const cur = side === 'buy' && kind === 'now' ? amount : count;
  return (
    <div className="tk">
      <Segmented full label="Buy or sell" value={side} onChange={setSide} options={[{ value: 'buy', label: 'Buy' }, { value: 'sell', label: 'Sell' }]} />
      <Segmented full label="When" value={kind} onChange={setKind} options={[{ value: 'now', label: 'At today’s price' }, { value: 'limit', label: side === 'sell' ? 'List at my price' : 'At my price' }]} />
      <label className="l" htmlFor={`amt-${p.id}`}>{side === 'buy' && kind === 'now' ? 'Credits to spend' : side === 'sell' ? `Shares to sell (you hold ${int(held)})` : 'Shares to buy'}
        <span className="field"><input id={`amt-${p.id}`} name="amount" inputMode={side === 'buy' && kind === 'now' ? 'decimal' : 'numeric'} autoComplete="off" value={cur} onChange={(e) => (side === 'buy' && kind === 'now' ? setAmount(e.target.value.replace(/[^\d.,]/g, '')) : setCount(e.target.value.replace(/\D/g, '')))} aria-invalid={!!err} /><span>{side === 'buy' && kind === 'now' ? 'credits' : 'shares'}</span></span></label>
      <div className="quick">{quick.map(([l, v]) => <button key={l} type="button" aria-pressed={cur === v} onClick={() => (side === 'buy' && kind === 'now' ? setAmount(v) : setCount(v))}>{l}</button>)}</div>
      {kind === 'limit' && <label className="l" htmlFor={`lim-${p.id}`}>{side === 'buy' ? 'Most you’ll pay per share' : 'Least you’ll accept per share'}<span className="field"><input id={`lim-${p.id}`} inputMode="decimal" autoComplete="off" value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^\d.]/g, ''))} /><span>credits</span></span></label>}
      {err ? <p className="err" role="alert">{err}</p> : kind === 'limit' ? (
        <p className="say">Your order waits until a fan {side === 'buy' ? 'sells' : 'buys'} at <b>{credits(lim)}</b> or {side === 'buy' ? 'less' : 'more'}. Best price now: <b>{credits(side === 'buy' ? book.asks[0]?.price : book.bids[0]?.price)}</b>. You can cancel it in Portfolio.</p>
      ) : q && q.side === 'buy' ? (<>
        <p className="say">That buys <b>{fmtShares(q.shares)}</b> at <b>{credits(q.average)}</b> each, fees included, and adds <b className="rating">{credits(q.payoutDay)}</b> a day to your payouts while his rating holds.</p>
        <dl>{fanN > 0 && <><dt>From fans selling</dt><dd>{fmtShares(fanN)} at {credits(fanAvg)}</dd></>}{minted && <><dt>New shares</dt><dd>{int(minted.shares)} at {credits(minted.price)}</dd></>}<dt>Fees, included</dt><dd>{credits(q.fees)}</dd><dt>You pay</dt><dd>{credits(q.spent)}</dd></dl>
      </>) : q ? (<>
        {q.shares > 0
          ? <p className="say">You’d receive <b>{credits(q.received)}</b> for {fmtShares(q.shares)}, after {credits(q.fees)} in fees, and give up <b className="rating">{credits(q.payoutDay)}</b> a day in payouts.{q.unsold > 0 && <> Fans are bidding for no more than that, so <b>{int(q.unsold)}</b> would stay unsold.</>}</p>
          : <p className="say">No fan is bidding right now. Name your price and your shares wait in the book until a fan takes them.</p>}
        {q.unsold > 0 && <button type="button" className="btn press" style={{ alignSelf: 'flex-start' }} onClick={() => { setKind('limit'); setCount(String(q.unsold)); setLimit(money(toCents(book.asks[0]?.price ?? price))); }}>{q.shares > 0 ? `List the other ${int(q.unsold)} at my price` : `List ${int(q.unsold)} shares at my price`}</button>}
      </>) : null}
      <HoldButton onConfirm={confirm} disabled={!!err || (kind === 'now' && (!q || q.shares === 0))}>{kind === 'limit' ? `Hold to place the order` : q ? `Hold to ${side} ${fmtShares(q.shares)}` : `Hold to ${side}`}</HoldButton>
      <p className="tiny faint">Play credits. A share’s price is set by fans and the public curve. It is not a claim on any real transfer fee.</p>
    </div>
  );
}

export function Player({ id }: { id: string }) {
  const p = useMemo(() => getPlayer(id), [id]);
  const book = useMemo(() => p && getBook(id), [id, p]);
  const mk = p && marketOf(id);
  const w = useWallet(); const toast = useToast(); const desk = useMedia('(min-width: 900px)');
  const price = useLivePrice(book?.price ?? 1);
  const [at, setAt] = useState<number | null>(null);
  const [side, setSide] = useState<'player' | 'share'>('player');
  const [sheet, setSheet] = useState(false);
  const [allMatches, setAll] = useState(false);
  if (!p) return <div className="page narrow"><h1>We couldn’t find that player</h1><p className="muted">The link may be out of date. <a className="link" href={href.rankings}>Browse the rankings</a> or search by name.</p></div>;
  const dates = p.history.map((h: any) => h.date), prices = alignPrices(dates, p.price);
  const k = at ?? dates.length - 1, live = at === null;
  const pos = w.positions[id]; const watching = w.watch.includes(id);
  const pool = getPool(); const myPayout = pos?.shares ? pos.shares * book.payoutDay : 0;
  const matches = [...p.matches].reverse();
  return (
    <div className="page">
      <Back />
      <div className="head">
        <div><h1>{p.name}</h1><p className="sub">{p.position} at <a className="link" href={href.club(p.club.id)}><Crest name={p.club.name} url={p.club.crest} />{p.club.name}</a>, {p.age}, <Badge name={p.nation} url={p.nationCrest} />{p.nation}</p></div>
        <div className="actions">
          <button type="button" className="btn press" aria-pressed={watching} onClick={() => toast(toggleWatch(id) ? `Watching ${p.shortName}. Find him under Players you watch.` : `Stopped watching ${p.shortName}.`)}>{watching ? 'Watching' : 'Watch'}</button>
          <a className="btn press hide-phone" href={href.compare(id)}>Compare</a>
          <button type="button" className="btn press" onClick={async () => { try { await navigator.clipboard.writeText(location.href); toast('Link copied.'); } catch { toast('Copy this page’s address from your browser to share it.'); } }}>Share</button>
        </div>
      </div>
      <div className="pick"><Segmented full label="Side" value={side} onChange={setSide} options={[{ value: 'player', label: 'The player' }, { value: 'share', label: 'The share' }]} /></div>
      <div className={`halves ${side === 'share' ? 'show-share' : ''}`}>
        <p className="bridge">His rating sets what a share pays: <b>{book.payoutDay.toFixed(4)}</b> credits a day, from one pool shared by every player</p>
        <section className="half player" aria-labelledby="t-player">
          <div>
            <h2 className="lab" id="t-player">{live ? 'The player, OpenElo' : `OpenElo on ${dayYear(dates[k])}`}</h2>
            <span className="big rating"><Live value={p.history[k].rating} decimals={0} flash={false} /></span>
            {p.active === false && <p className="small" style={{ marginTop: 8 }}><span className="tag" style={{ marginLeft: 0 }}>Inactive</span> No match in the last 365 days, so he has no rank and his shares earn no dividend.</p>}
            <p className="small muted" style={{ marginTop: 8 }}><Change v={p.change.season} fmt={signedInt} /> this season. {ordinal(p.rank.world)} of {int(p.rank.worldOf)} in the world, {ordinal(p.rank.position)} of {int(p.rank.positionOf)} {p.position.toLowerCase()}s, {ordinal(p.rank.club)} at his club.</p>
          </div>
          <section className="section" aria-labelledby="wf-t"><h3 id="wf-t">How his rating adds up</h3><Waterfall parts={p.parts} rating={p.rating} /></section>
          <section className="section" aria-labelledby="season-t">
            <h3 id="season-t">His season against his club’s</h3>
            <div className="legend"><span><i style={{ background: 'var(--rating)' }} />{p.shortName}</span><span><i style={{ background: 'var(--rival)' }} />{p.club.name}</span></div>
            <Chart dates={dates} height={desk ? 170 : 150} fmt={int} active={at} onActive={setAt} area={false} ticks={3} moves={p.moves ?? []}
              series={[{ name: p.shortName, values: p.history.map((h: any) => h.rating), color: 'var(--rating)' }, { name: p.club.name, values: p.history.map((h: any) => h.clubRating), color: 'var(--rival)' }]}
              label={`${p.name}'s rating from ${int(p.history[0].rating)} to ${int(p.rating)}, against ${p.club.name} from ${int(p.history[0].clubRating)} to ${int(p.club.rating)}.`} />
          </section>
          <section className="section" aria-labelledby="m-t">
            <h3 id="m-t">What moved him</h3>
            <ul className="rows">{(allMatches ? matches : matches.slice(0, 6)).map((m: any) => (
              <li key={m.date} className="row" style={{ gridTemplateColumns: 'minmax(0,1fr) 52px 52px' }}>
                <span>{m.goalsFor}{'–'}{m.goalsAgainst} {m.home ? 'vs' : 'at'} {m.opponent}<span className="tiny faint" style={{ display: 'block' }}>{day(m.date)}, {m.minutes ? `${m.minutes} min` : m.listed ? 'unused' : 'not in the squad'}{m.goals ? `, ${m.goals} goal${m.goals > 1 ? 's' : ''}` : ''}{m.assists ? `, ${m.assists} assist${m.assists > 1 ? 's' : ''}` : ''}</span></span>
                <span className="num"><Change v={m.change} fmt={signedInt} /></span><span className="num rating">{int(m.rating)}</span>
              </li>))}</ul>
            <button type="button" className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setAll((v) => !v)}>{allMatches ? 'Show fewer' : `Show all ${matches.length} matches`}</button>
          </section>
          <IfHeMoved p={p} />
          <section className="section" aria-labelledby="n-t">
            <h3 id="n-t">Around him in the world rankings</h3>
            <ul className="rows">{p.neighbours.map((n: any) => <li key={n.id}><a className="row" href={href.player(n.id)} aria-current={n.id === id ? 'page' : undefined} style={{ gridTemplateColumns: '40px minmax(0,1fr) auto', fontWeight: n.id === id ? 600 : 400 }}><span className="faint small">{n.rank}</span><span>{n.name}<span className="tiny faint" style={{ display: 'block' }}>{n.club}</span></span><span className="rating">{int(n.rating)}</span></a></li>)}</ul>
          </section>
        </section>
        <section className="half share" aria-labelledby="t-share">
          <div>
            <h2 className="lab" id="t-share">{live ? 'The share, live price' : `Price on ${dayYear(dates[k])}`} {!marketIsReal && <span className="mocknote">Simulated</span>}</h2>
            <span className="big"><Live value={live ? price : prices[k]} /></span>
            <p className="small muted" style={{ marginTop: 8 }}><Change v={live ? price - prices[prices.length - 2] : prices[k] - prices[Math.max(0, k - 1)]} fmt={(v) => signedCredits(v)} suffix={live ? ' this week' : ' that week'} />. New shares cost {credits(book.newShare)}. {mk?.holders ?? book.holders} fans hold him.</p>
          </div>
          <section className="section" aria-label="Price over the season">
            <Chart dates={dates} height={desk ? 190 : 160} fmt={(v) => credits(v)} active={at} onActive={setAt} ceiling={{ value: book.newShare, label: `New ${credits(book.newShare)}` }}
              series={[{ name: 'Price', values: prices, color: 'var(--up)' }]} label={`Price per share from ${credits(prices[0])} to ${credits(prices[prices.length - 1])}. Dashed line: new shares at ${credits(book.newShare)}.`} />
            <p className="tiny faint">Move across either chart to see any matchday. His rating moves after each match; the price follows.</p>
          </section>
          {desk && <section className="section" aria-labelledby="tk-t"><h3 id="tk-t">Buy or sell</h3><Ticket p={p} book={book} price={price} /></section>}
          {pos?.shares > 0 && (
            <section className="section" aria-labelledby="pos-t"><h3 id="pos-t">Your shares</h3>
              <dl className="facts"><div><dt>You hold</dt><dd>{int(pos.shares)}</dd></div><div><dt>Worth now</dt><dd>{credits(pos.shares * price)}</dd></div><div><dt>Price gain</dt><dd><Change v={pos.shares * price - pos.costCents / 100} fmt={(v) => signedCredits(v)} /></dd></div><div><dt>Pays you a day</dt><dd className="rating">{credits(myPayout)}</dd></div></dl>
            </section>)}
          <section className="section" aria-labelledby="bk-t"><h3 id="bk-t">Who is buying and selling</h3>
            <ul className="book" aria-label="Fans selling, highest first">{book.asks.slice(0, 4).reverse().map((a: any) => <li key={a.price}><i style={{ width: `${Math.min(100, a.shares * 1.5)}%`, background: 'var(--down-soft)' }} /><span className="down">{credits(a.price)}</span><span className="muted">{int(a.shares)} shares</span></li>)}</ul>
            <p className="book-mid"><span>Last {credits(book.price)}</span><span>New shares {credits(book.newShare)}, any amount</span></p>
            <ul className="book" aria-label="Fans buying, highest first">{book.bids.slice(0, 4).map((b: any) => <li key={b.price}><i style={{ width: `${Math.min(100, b.shares * 1.5)}%`, background: 'var(--up-soft)' }} /><span className="up">{credits(b.price)}</span><span className="muted">{int(b.shares)} shares</span></li>)}</ul>
          </section>
          <section className="section" aria-labelledby="pay-t"><h3 id="pay-t">What you’re paid on</h3>
            <p className="small muted">Every day one pool pays the whole market, split by each player’s rating, never by his price. Today the pool pays out {credits(pool.payoutToday)} credits. Each of his shares earns <b className="rating">{book.payoutDay.toFixed(4)}</b> while his rating stays at {int(p.rating)}; if it rises, so does the payout. Shares have no end date and are never bought back: you sell to fans who are bidding.</p>
          </section>
        </section>
      </div>
      {!desk && <div className="phonebar"><span className="t"><b><Live value={price} /></b>credits a share{pos?.shares ? `, you hold ${int(pos.shares)}` : ''}</span><button type="button" className="btn primary press" onClick={() => { setSide('share'); setSheet(true); }}>Trade</button></div>}
      <Sheet open={sheet} onClose={() => setSheet(false)} title={`Trade ${p.name}`}><Ticket p={p} book={book} price={price} onDone={() => { setSheet(false); setSide('share'); setTimeout(() => document.getElementById('pos-t')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 350); }} /></Sheet>
    </div>
  );
}

/* The price series (a few trades) and the rating history (every match) have different dates: carry the last price forward onto each match date. */
function alignPrices(dates: string[], price: { date: string; price: number }[]): number[] {
  if (price.length === dates.length) return price.map((x) => x.price);
  let j = 0, cur = price[0]?.price ?? 0;
  return dates.map((d) => { while (j < price.length && price[j].date <= d) { cur = price[j].price; j += 1; } return cur; });
}
