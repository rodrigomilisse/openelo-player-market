# ADR-0021: market-service: what is missing for the beta, and short selling

- **Status**: Proposed (plan). Part A lists the missing features with a build order;
  Part B proposes how short selling would work. Nothing here is built yet.
- **Date**: 2026-12-01

## Context

`market-service` today has the ledger, wallets, sign-up, play-money deposits and
withdrawals, minting and redeeming on the curve (placeholder curve, heat), and the P2P
limit order book (place, match on arrival, cancel, escrow). The read side has one
endpoint, `GET users/{userId}/balances`. Supply and quote answer `501`.

The site's market pages (`frontend/web/site/FEATURES.md`) assume much more: a market
list, an order book, combined quotes, open orders, positions with cost basis, price
history, an activity feed, a watchlist, and dividends. The owner also wants short
selling planned.

Constraints that every feature below keeps (Spec §3, ADR-0010):

- The operator never trades, holds inventory, or picks a price or a quantity.
- Every price the platform honours comes from the public curve formula or from
  users' own orders.
- Payouts never exceed the pool; no promised multiples.
- Trading never pauses for matches.

## Owner's decisions (2026-12-03)

- **No redemption.** The curve only issues shares; it never buys them back. The way out of a position is selling
  to another trader's bid. `POST curve/redeem` and the SELL quote answer 410; the books show no redeem price.
  Consequence: a holder can sell only when someone bids, so a thin market means shares that cannot be sold.
- **The P2P fee is 5% on the taker's side** (already in `TradeFee`); the maker gets exactly their limit price. The
  fee goes to the platform account today and, per ADR-0019, will be paid into the dividend pool.
- **The curve shape and heat constants are the ones in the code** (closes A3.2).
- **Share terms are undecided** (A3.4): the site's 3-year countdown is removed until they are.

## Part A: missing features, in build order

### A1. Required for a closed beta (play money)

1. **Shares know their player.** Today a share is a bare UUID (the id of its pool
   account). Add `shares (share_id, player_id, listed_at)`, with `player_id` the
   rating-service id. Listing stays the operator's only market action and follows a
   public rule: every player in rating-service's published list with at least 10
   club appearances in the last 730 days (the build's indexable rule) is listed, by a
   daily job. No delisting (ADR-0010 decision 10).
2. **Identity from the token, not the body.** Every write endpoint takes `userId`
   in its body today. Replace it with the authenticated subject (ADR-0022). A user
   can only read their own balances, orders and history.
3. **Idempotency keys on every write** (ADR-0004): mint, redeem, place, cancel,
   deposit, withdraw, claim. Header `Idempotency-Key`, stored with the response for
   24 hours.
4. **Quote and supply** (`501` today). `GET curve/shares/{id}/quote?side=&amount=`
   from the `Quoter`, `GET curve/shares/{id}/supply` from the pool balance. Both read
   Postgres (ADR-0016 decision 9).
5. **Combined buy and sell quotes** (the site's `getQuote`): "fills from fans, then
   new shares on the curve". A deterministic router, public and the same for everyone:
   a buy takes asks from the book while the next ask is below the curve's marginal
   mint price, then mints the rest; a sell hits bids while the best bid is above the
   redeem price, then redeems. The router is a client of both venues and changes
   neither (ADR-0010, "separate venues"). `GET market/{playerId}/quote?side=&shares=`
   returns the legs, fees and average price; `POST market/{playerId}/orders` with
   `type: MARKET` executes them in one transaction, refusing if the result differs
   from the quote by more than a client-given `maxCost` / `minProceeds`.
6. **Read endpoints for the market pages**:
   - `GET market/players`: one row per listed player: last price, mint price, best
     bid and ask, 24 h change and volume, holders, supply; sort and filter server-side.
   - `GET market/players/{playerId}/book?depth=`: price levels with total quantity,
     plus the curve's mint and redeem prices as depth (Spec §3: "shown as depth").
   - `GET market/players/{playerId}/prices?interval=1h|1d&from=`: candles from trades
     and mints.
   - `GET market/players/{playerId}/trades?limit=`: recent fills, anonymous.
7. **Per-user read endpoints** (`/me/...`, authenticated):
   - `GET me/positions`: shares, average cost, dividends received and unclaimed,
     value at last price and at redeem price. Cost basis is the **average cost**
     (what the site already does); FIFO lots are only needed if share terms
     (decision A3.4) are adopted.
   - `GET me/orders?status=open|filled|cancelled`.
   - `GET me/activity?before=&limit=`: trades, mints, redeems, payouts, deposits,
     withdrawals, one feed, newest first.
   - `GET/PUT/DELETE me/watchlist/{playerId}`.
   - `POST me/practice/reset`: play-money mode only; closes positions at the redeem
     price and resets credits to 1,000.
8. **Play money only.** Deposits are a faucet (1,000 credits at sign-up) and
   withdrawals are disabled outside development. Real money waits for the legal
   classification (Spec §4).
9. **Dividends** as planned in ADR-0020 (settlement inside balance changes,
   `me/dividends`, claim).

### A2. Before an open beta

1. **Pool rollover** (ADR-0015) and the per-user lock, so busy accounts stay fast.
2. **Outbox and events**: `trade.executed`, `share.minted`, `share.redeemed`,
   `order.placed`, `order.cancelled`, `dividend.settled`, for audit-service and the
   read side (ADR-0001).
3. **Time in force**: good-till-cancelled (today's behaviour), immediate-or-cancel,
   fill-or-kill, and good-till-date with expiry by a scheduled job.
4. **Realtime**: server-sent events on `market/players/{id}/stream` (book, last
   trade) and `me/stream` (fills, balances), so pages stop polling.
5. **Rate limits** at the gateway per user and per IP; a per-user cap on open orders.
6. **Alerts**: rating or price moves on held and watched players (email or push).

### A3. Decisions needed from the owner

1. The stake split and with it whether redemption exists (ADR-0019 open point 1).
2. The real curve shape and heat constants (ADR-0010 open point 1).
3. The P2P fee (ADR-0019 open point 3).
4. **Share terms** (the site shows a 3-year term): whether shares mature, and what
   happens at maturity. Not adopted by any ADR; the site's countdown should be removed
   until it is.

## Part B: short selling

### What it is for

A short seller borrows shares, sells them, and later buys them back to return them.
It lets traders act on a view that a player is overpriced, which pulls prices toward
what the ratings justify (the ADR-0019 tote board). Without shorts, a player's price
can only be pushed down by holders selling.

### Proposed design

1. **Only borrowed shares can be sold short; never naked.** A short sale needs shares
   borrowed from another user first. The operator never lends, never borrows, and the
   pool never lends. This keeps the operator out of the trade (Spec §3).
2. **Lending is opt-in, per user, per player.** A holder marks some shares as
   lendable at a minimum fee (basis points per day). Lendable shares stay in the
   holder's wallet and keep earning dividends until borrowed. A borrow takes the
   cheapest offers first, in time order at equal fees: a book, like P2P, with no rate
   set by the operator.
3. **A loan moves the shares, with collateral.** Borrowing `n` shares posts them from
   the lender to the borrower, and posts the borrower's collateral in credits to a new
   per-loan collateral account (an account in the ledger, like escrow). A `share_loans`
   row records lender, borrower, share, quantity, fee rate and opening time; what is
   still owed is derived from postings, like `open_orders` (ADR-0006).
4. **The cost to close is bounded by the curve, so margin is formula-based.** Minting
   is always available at the curve price plus heat, so the most a short seller can
   need to buy back `n` shares right now is the mint quote for `n` shares. That is a
   public formula, not a mark set by anyone:

   ```
   coverCost(n) = Quoter.quoteMint(share, n) total (backing + revenue + mint fee)
   initial margin:     collateral ≥ 1.5 × coverCost(n)
   maintenance margin: collateral ≥ 1.2 × coverCost(n)
   ```

   Using the mint quote (an upper bound) rather than the best ask means a thin or
   spoofed book cannot trigger or avoid a liquidation.
5. **Liquidation is a public rule run by a job, not a decision.** When collateral
   falls below the maintenance margin (checked after every mint of that share, since
   only mints move heat and supply up, and every 5 minutes), the loan is closed: the
   router (A1.5) buys `n` shares from the book below the mint price and mints the
   rest, paid from the collateral; the shares go back to the lender, the rest of the
   collateral back to the borrower. If collateral cannot cover it (impossible while
   the margins hold, since minting is bounded by `coverCost`), the loss is the
   borrower's negative balance, never the lender's or the pool's.
6. **The borrower pays the lender's dividends and a fee.** While a loan is open, the
   borrower owes the lender every dividend the borrowed shares would have earned (the
   dividend index, ADR-0020 decision 4) plus the borrow fee. Both settle from the
   collateral, through the same lazy settlement, whenever the loan changes and at
   least daily. The shares themselves are held by whoever bought them and earn the
   real dividend from the pool; the lender's dividend comes from the borrower, so the
   pool never pays twice for one share and `W` (ADR-0020) counts real shares only.
7. **Recall.** A lender can recall shares. The borrower has 3 days to return them;
   after that the loan is closed as in decision 5. Lenders who want shares back sooner
   can sell them; a buyer takes over the lent shares' claim with the loan
   (the lending book moves with the shares).
8. **Limits for launch**: shorts on players with at least 10,000 shares supply and a
   lending book; per-user short exposure capped at 25% of their account value; no
   shorts in the first 7 days after a player is listed.
9. **Endpoints**: `POST lending/offers`, `DELETE lending/offers/{id}`,
   `GET lending/players/{id}` (available to borrow, rates), `POST shorts` (borrow and
   sell in one transaction, with `maxFee`), `POST shorts/{id}/cover`,
   `POST lending/loans/{id}/recall`, `GET me/shorts`, `GET me/loans`.

### Not before

- **Legal classification first.** Short selling makes the product look more like a
  financial derivative than a game (Spec §4). It should not ship before the
  regulatory opinion, and not in the closed beta.
- After dividends (ADR-0020) and the router (A1.5) exist, since shorts depend on both.

### Alternatives considered

- **Synthetic shorts against the platform** (contracts for difference): the operator
  becomes the counterparty and owes the gain, the Football Index failure. Rejected.
- **Borrowing from the curve's pool**: the reserve backs redemptions; lending it out
  breaks the solvency guarantee (Spec §3). Rejected.
- **Margin on the best bid or last price**: thin books are easy to move; a formula
  mark (the mint quote) cannot be pushed by anyone.
- **Inverse shares that pay when a rating falls**: they would need their own pool
  funded by someone's loss, so a promised payout. Rejected.

## Open points

1. Margin multiples (1.5, 1.2) and the recall period are placeholders.
2. Whether part of the borrow fee goes to the dividend pool (the platform's cut is 0%).
3. Whether redeeming borrowed shares on the curve is allowed (it lowers supply and
   so the cost to cover; leaning: P2P sales only).
