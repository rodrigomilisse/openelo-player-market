# Features the frontend assumes

Everything below is mocked in `mock.js` / `api.js` today. Each item is what a screen needs from the backend;
the mechanics (fees, drain, pool, issuance) are placeholders to be replaced by the real rules.

Served by market-service when `config.js` sets `marketApi` (marked **[backend]**): the practice account, positions
with average cost, open orders, activity, watchlist, the book, quotes, trades, price history, holders. Still mocked
either way: dividends (pool, projection, payouts: dividend-service, ADR-0020), sign-in (ADR-0022).

## Accounts and money
- [ ] **Accounts and sign-in.** Without `marketApi` the wallet lives in `localStorage` (`openelo-play-wallet`); with it, on market-service, remembered by id, with an optional email-and-password sign-in on `account.html` (built into market-service for the beta; Google/Apple and password reset are not built, ADR-0022).
- [ ] **Wallet balance, deposits, withdrawals.** Play money starts at 1,000 credits. Needed: real or play balances, top-ups, KYC hooks if real money.
- [ ] **Reset practice account** (Activity). Keep for a play-money mode.

## Trading (Trade, Rankings)
- [ ] **Order book per player** (`getBook`): bids, asks, last price, new-share price.
- [ ] **Quotes** (`getQuote(id, side, amount)`): fills from fans, then new shares on the curve; fees; average price.
- [ ] **Order execution** (`recordTrade`): atomic fill, balance and position update, fee accounting. Today it trusts the quote.
- [ ] **Limit orders / open orders.** Front built (trade page and portfolio, kept in the browser, filled against the mock book). Needs a real matching engine.
- [ ] **Price history** per player (trade chart, sparklines, "this week", "season").
- [ ] **Holders count** per player.
- [ ] **Market list** (`getMarket`) with search and sort server-side once it's large.

## Positions (Portfolio)
- [ ] **Positions with cost basis** (`positions[id] = { shares, cost, dividends }`). Selling reduces cost pro rata (average cost). Decide FIFO vs average.
- [ ] **Dividends received per position** and in total.
- [ ] **Valuation** at last price (or mid / best bid: decide).

## Dividends (Portfolio, Dividends tab)
- [ ] **Dividend engine** **[backend]**: market-service pays once a day (00:00 UTC, checked hourly) 0.35% of the pool (every mint and trade fee) over all shares held, weight 2^(rating/96), inactive players weigh nothing; the site projects the next payout from the real pool. Still to do: ADR-0020's index and a separate service. Original spec: pool balance, drain per day, inflows (fees, new-share money), payout per share = drain × pool × w / Σ held weight, w = 10^(rating/400) (ADR-0019).
- [ ] **Pool stats** (`getPool`): balance, drain, today's payout, total held weight, next payout time.
- [ ] **Projection** (`getProjection(positions)`): next payout if ratings stay as they are, per position and total, and the reader's share of held weight.
- [ ] **Projection range**: today ±14 rating points as "one typical match". Better: from the player's next fixture and his rating volatility.
- [ ] **Payout history** per user (Dividends, Activity). **[backend]** real payouts show here and the preview button is hidden; `simulatePayout()` stays for the no-backend mock.
- [ ] **Payout history** per user (Dividends, Activity). Preview payouts are no longer faked: the portfolio shows a live projection you can edit (`getProjection(positions, { balance, drain, shift })`); history fills when real payouts exist.
- [ ] **Payout schedule**: daily at UTC midnight assumed (countdown). Decide the real cadence.
- [ ] **Share term / expiry** (3-year term, `SHARE_TERM_YEARS` in `api.js`). Front shows "Matures" per position from the first buy; the real rule needs per-lot terms and what happens at maturity.

## Lists and feed
- [ ] **Watchlist** persistence (`toggleWatch`).
- [ ] **Activity feed**: trades, payouts, later deposits and withdrawals.
- [ ] **Alerts**: price or rating moves on held and watched players (not built).

## Data
- [ ] **Daily rating snapshots** so payouts use the rating at payout time.
- [ ] **Fixtures** for the projection range and "plays next" hints.
- [ ] **Realtime updates** (prices, book, balance) via websocket or polling. Pages refresh on return (`pageshow-again`) only.
