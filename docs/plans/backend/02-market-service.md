# 02. Market service for real

`market-service` already holds the hard part. This plan lists what is missing to put it behind the site as a **play-money** market and replace `mock.js`.

## What exists (read from `services/market-service`)

- `ledger`: accounts, transactions, postings (V1 to V9, V16/V17: balance view, index), idempotent record types.
- `pricing`: `Curve`, `Heat`, `Fee`, `Quoter`, `Quote`, `ShareService` (ADR-0009, ADR-0010).
- `trading`: `SignUpController` (`POST /users`), `WalletService`, `BankController` (`POST /bank/deposit`, `/bank/withdraw`),
  curve venue (`POST /curve/shares`, `/curve/mint`, `/curve/redeem`, `GET /curve/shares/{id}/quote` which returns **501**),
  P2P (`POST /p2p/orders`, `/p2p/orders/{id}/cancel`, `OrderBook`, escrow holds, frontier model ADR-0012).
- `projection`: Redis balance projection, `GET /users/{id}/balances`, `GET /curve/shares/{id}/supply`.
- `common`: manual dev clock (`/dev/clock`), ids, base entities.
- Flyway V1 to V17 (order book V13/V14). One test (`MarketServiceApplicationTests`).

## Gaps to close, in order

### G1. Authentication and authorisation (blocker)
- Today the request body carries `userId` and nothing checks it: anyone can mint for anyone. Add Spring Security as an OAuth2 resource server (JWT from Keycloak or Cognito, see roadmap decision 2). `userId` = token subject mapped to the ledger user; ignore any id in the body.
- Roles: `user`, `ops` (deposit/credit top-ups in play money), `service` (dividend job). Disable `/dev/clock` and anything under `/dev` in the `prod` profile.
- Rate limits per user on write endpoints; request size limits; validation on every DTO (`// TODO validate args` exists in `CurveVenueController`).

### G2. Idempotency and error contract
- `Idempotency-Key` header on mint, redeem, order, cancel, deposit; store key plus response hash in a table (ADR-0004 puts it at the API layer). A replay returns the original result.
- Problem-detail JSON errors with stable codes (`INSUFFICIENT_CREDITS`, `INSUFFICIENT_SHARES`, `PRICE_MOVED`, `MARKET_PAUSED`), since the browser must show them.
- Quotes carry a `quoteId` and expiry; execution takes `maxCost` (slippage guard) so heat moving between quote and fill cannot surprise the user.

### G3. Share to player link (ADR-0016 open point 2)
`POST /curve/shares` creates a share with no player. Add `share_player(share_id, player_id text unique, provider_id int)` and an admin/seed job that lists a share for each rated player the market should offer (start with the top 300 active players for the beta, not 16,579).
Canonical key: the **provider id** (stable), with the slug for display, matching `rating_point` ids in 01. A `GET /market/players` read model returns id, name, club, rating, last price, 24 h and season change, holders, supply: the shape `getMarket()` expects.

### G4. Read models the frontend needs (`FEATURES.md`)
| Frontend call | New endpoint | Source |
|---|---|---|
| `getMarket()` | `GET /market/players?sort=&page=` | share list + latest quote + rating from 01 (HTTP or replicated table) |
| `getBook(id)` | `GET /p2p/books/{shareId}` (bids, asks, last price, new-share price) | `OrderBook`, `Quoter` |
| `getQuote(id, side, amount)` | `GET /curve/shares/{shareId}/quote?side=&amount=` | implement the 501: fills from the book first, then the curve; returns fees and average price (the mock does this in `quote()`) |
| price history, sparklines | `GET /market/players/{id}/prices?range=` | `price_point` table written by a job from trades (open, high, low, close per day) |
| holders count | field in the market list | count of accounts with balance greater than zero, projected |
| positions with cost basis | `GET /users/{id}/positions` | derive from postings; decide average cost vs FIFO (the mock uses average; ledger lots are needed later for per-lot term) |
| activity feed | `GET /users/{id}/activity` | trades, deposits, dividends |
| wallet and balances | `GET /users/{id}/balances` (exists, ADR-0016) | Redis, Postgres fallback |
| orders | `POST /p2p/orders`, cancel, `GET /users/{id}/orders` | exists plus list |
| watchlist | `PUT/DELETE /users/{id}/watch/{playerId}` | small table; or keep in `localStorage` for the beta |
| practice reset | `POST /users/{id}/reset` (play-money only, `ops` or self) | closes positions, resets credits |

### G5. Play-money mode
Sign-up grants 1,000 credits through the existing deposit path with a fixed `grant` account as counterparty (so the ledger still balances and the grant total is auditable). No withdrawals in play-money mode (disable `/bank/withdraw`). Every response carries `"currency":"play"`, and the UI copy already says so.

### G6. Heat rework and constants
ADR-0016 notes "the heat rework": confirm the constants (`step`, `s0`, `tau`) and the mint fee (mock: taker 5%, mint 10%) before any user sees a price. They are public and the same for every player (ADR-0010). Property tests: splitting an order changes neither cost nor heat; redeem pays the base curve; mint-redeem round trip costs at least the mint fee.

### G7. Dividend integration
Table `dividend_day(day, snapshot_id, payable_debited, applied_at)` and `dividend_index(day, share_id, per_share numeric)`; endpoint `POST /internal/dividend/days` for the dividend job (role `service`, idempotent by `day`). Settlement logic is in [03](03-dividend-service.md).

### G8. Events and projections
Keep the outbox table, but skip Kafka for v1: the Redis projector can read the outbox with the existing poller. Add a nightly reconciliation job that rebuilds balances from Postgres and compares them to Redis.

## Wiring the frontend (`api.js`)

1. Add `CONFIG.apiUrl` and `CONFIG.marketMode: 'local' | 'api'` (default `local`). In `local` nothing changes (the demo keeps working).
2. New `market-client.js` implementing the same function names (`getMarket`, `getBook`, `getQuote`, `getPool`, `getProjection`, `wallet`, `recordTrade`, `placeOrder`, `cancelOrder`, `toggleWatch`, `simulatePayout` removed) with `fetch` and the bearer token; `api.js` re-exports them from either implementation.
3. Auth UI: sign-in/out, token storage (memory plus refresh cookie, not `localStorage`), a signed-out state that shows prices and disables trading ("Sign in to trade").
4. Remove client-side money logic: `recordTrade`, `checkOrders` and `simulatePayout` mutate the wallet in the browser. In `api` mode every balance comes from the server; keep local mode only as a "demo mode" banner.
5. Pages: `trade.html`, `portfolio.html`, `activity.html`, `watchlist.html`, `rankings.html` (market columns). Poll balances every 15 s or after each write; websockets later.
6. `CONFIG.production` builds: `deploy.sh` and the gate stay as they are. The market switch is a separate setting; do not touch `production`/`staticPages` by hand.

## Testing
- Testcontainers for Postgres and Redis in `mvnw verify`; replace the single smoke test.
- Ledger invariants as property tests: every transaction sums to zero; no overdraft; supply equals pool balance; concurrent mint/redeem/orders on one player (50 threads) keep invariants.
- Contract tests with the front end: Prism/OpenAPI from `springdoc`, checked against `api.js` expectations.
- Chaos: kill Redis mid-run; reads fall back to Postgres (ADR-0014 decision 10, open point 1).

## Effort
G1 3 days, G2 2, G3 2, G4 5, G5 1, G6 3, G7 (with 03), G8 2, frontend wiring 5, tests throughout: about 3 weeks for one developer.
