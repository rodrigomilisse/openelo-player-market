# 03. Dividend service for real

Source of truth: ADR-0019 (Proposed) and Spec §3. Today `dividend-service` is a README. The browser simulates it in `mock.js`
(`POOL = { balance: 182000, drain: 0.0035, inflowDay: 640 }`, `weightOf(rating)`, `payoutPerShare`, `projection`) and `api.js` `simulatePayout()`.
This plan builds the real one so the numbers on the Portfolio and Dividends pages come from the ledger.

## 1. The rule (from ADR-0019)

Per day:
```
P      = f × pool_balance                       payout of the day; f = drain rate (decision: about 0.0035, i.e. about 10% a month)
w(p)   = 10^(rating_p / S)                      S between 400 and 500 (decision); only differences matter
W      = Σ_p  held_shares(p) × w(p)             over every share held by users (escrowed shares count for their owner)
d(p)   = P × w(p) / W                           credits per share of player p today
holder gets  shares_held(p) × d(p)
```
Properties to assert in tests: Σ_p held(p) × d(p) = P ≤ pool; adding the same points to every rating changes no payout (weights are ratios);
holding more of a player never raises his d(p) (it lowers everyone's a little); a player nobody holds contributes nothing and needs no rule.

## 2. Exactness (the ADR notes it is not bit-exact in floating point)

- Money in **micro-credits** (integer, 1 credit = 1,000,000), as in the ledger's amounts; never `double`.
- Weight: use `2^(rating/120)` (the ADR's note; it equals `10^(rating/S)` with `S = 120 / log10(2) ≈ 398.6`, so S is effectively 400) so it is an integer shift plus a published 120-entry table of `2^(k/120)` in fixed point (Q64), **or** fix `S` and compute `10^(r/S)` with `BigDecimal` at 40 digits, `HALF_EVEN`, published as the reference. Decide once (decision), then publish the table in `docs/` with a Python reference (`research/dividend_reference.py`) used as the golden test.
- Per-share payout `d(p)` rounded **down** to 1 micro-credit; the dust stays in the pool. Actual debit = Σ_p supply_held(p) × d(p).

## 3. Data flow (index pattern, ADR-0019 "leaning")

Daily payout adds to a running **index** per player (like reward-per-token in staking contracts). Holders settle lazily.

1. `rating-service` publishes snapshot day D (`snapshot` row status `published`, see 01).
2. Dividend job for day D (idempotent by `day`):
   1. read ratings of the snapshot, holdings totals and the pool balance from market-service at a **cut-off instant** (00:00 UTC of D+1), consistently (one request, one DB transaction in market-service, REPEATABLE READ);
   2. compute `W`, `d(p)`; build the `DividendDay` document: `{day, snapshotId, formulaVersion, S, f, poolBefore, payout, totalWeight, perShare: {playerId: microcredits}}`; store it in the dividend DB (immutable, hash it);
   3. send it to `POST /internal/dividend/days` on market-service.
3. market-service, in **one transaction**: records `dividend_day`, moves `payoutActual` from the pool account to a `dividends_payable` account (ledger postings), and inserts `dividend_index(day, share_id, per_share)` rows. A replay with the same `day` and hash returns 200 and does nothing; a different hash for a settled day is a 409 alarm.
4. Settlement per holder (inside market-service, same transaction as the balance change): when a user's balance of a share changes (mint, redeem, trade, escrow) or on `POST /users/{id}/dividends/claim`, credit `shares_before × (index_now − index_at_last_settle)` from `dividends_payable` to the user's wallet, then store `index_at_last_settle`. A scheduled sweep settles everyone weekly so `dividends_payable` does not hold orphaned money.
5. Shares in escrow earn for the order owner (ADR-0019); newly minted shares start from `index_now` (no back pay).

Why a payable account: if the day's payout stayed in the pool until each holder settles, tomorrow's `f × pool` would count money already owed. The debit at day close avoids double counting.

Boundary: dividend-service computes and publishes; market-service owns all postings (ADR-0001: ledger never split).

## 4. Inflows to the pool (ADR-0019 decision 5)

Every credit paid for a non-redeemable part and every P2P fee goes to the one pool: in market-service route fee postings (`fees` account) to `pool_dividends` daily, or make `fees` itself the pool. Mint premium and mint fee go there too (ADR-0010 decision 6). The reserve that backs redemption is separate and is **never** touched.

## 5. API (matches what the pages call today)

| Endpoint | Frontend | Returns |
|---|---|---|
| `GET /dividends/pool` | `getPool(extraWeight)` | `{balance, drain, todayPayout, totalWeight, inflowDay, nextPayoutAt}`; `extraWeight` query supports "what if I buy" |
| `POST /dividends/projection` `{positions}` | `getProjection(positions)` | `{next, rows:[{id, name, shares, next, ratePerShare}], shareOfWeight}`; uses current ratings and holdings, no future guess |
| `GET /dividends/players/{id}` | player and trade pages | payout per share today, 30-day history |
| `GET /users/{id}/dividends` (market-service) | Portfolio, Activity | history and totals per position |
| `GET /dividends/days/{day}` | transparency page | the immutable `DividendDay` document (public: this is what makes the payout auditable) |

Projection range ("today ±14 rating points") stays a front-end estimate until fixtures exist (`FEATURES.md`).

## 6. Storage (dividend DB, Flyway)

```sql
CREATE TABLE dividend_day (day date PRIMARY KEY, snapshot_id bigint NOT NULL, formula text NOT NULL, s_param int NOT NULL, f_micro bigint NOT NULL,
                           pool_before bigint NOT NULL, payout bigint NOT NULL, total_weight numeric NOT NULL, doc_hash text NOT NULL,
                           status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), applied_at timestamptz);
CREATE TABLE dividend_rate (day date REFERENCES dividend_day, player_id text, per_share bigint NOT NULL, held bigint NOT NULL, PRIMARY KEY (day, player_id));
```
Parameters (`S`, `f`) are versioned constants in a `dividend_params` table with `effective_from`: changes are announced in advance (Spec §3) and never applied to a past day.

## 7. Scheduling and failure handling

- Trigger: event from the daily job after a snapshot is published, not a wall-clock cron alone. If the snapshot for day D is missing at 03:00 UTC, **skip and alert**; never pay on stale ratings, and never pay twice (idempotent by day). Missed days are caught up in order the next time.
- States: `computed` → `sent` → `applied`; the job resumes from the last state.
- Run as a short-lived container (`docker compose run --rm dividend`) so it needs no resident memory on the pilot box (04).

## 8. Open points that change the code (need decisions)

1. **Stake split A/B/C** (ADR-0019): with C only about 10% of a purchase is non-redeemable and the pool is fed mostly by fees and heat.
2. **Sniping**: holding at the cut-off instant earns a whole day. Options: accept; use the **minimum balance over the day** (needs a daily low-water mark per account and share); or time-weight. Simplest honest rule for the beta: balance at the cut-off, published in advance.
3. `S` and `f`; whether to pay retired players' fading weight or stop at replacement level (1,250, weight about 1% of a 2,000 player).
4. Whether inactive players (fix 08) keep earning: weight is from the published rating, so a decayed rating gives a small weight. Make sure the ratings used are the **same published snapshot numbers** the site shows.
5. Concentration check (ADR-0019 open point 5): share of the day's pool the top 1% and 10% would take at the chosen `S` from current ratings. Run it on `rankings.json` before choosing `S` (a 20-line script).

## 9. Tests

- Property tests (jqwik): Σ payouts ≤ pool; uniform shift invariance; monotonicity; replay idempotence; rounding dust ≥ 0 and < number of shares.
- Golden test: 50 players, fixed holdings, Python reference vs Java to the micro-credit.
- Integration (Testcontainers): three consecutive days with trades between; ledger balances; `dividends_payable` equals Σ unsettled accruals.
- Simulation: 1,000 users, random holdings, 365 days: pool never negative, payable equals accruals, total paid ≈ 1 − (1−f)^365 of inflows.

## 10. Effort

Reference script and parameter study 2 days; dividend job and DB 4 days; market-service settlement and index 5 days; endpoints and Portfolio wiring 3 days; tests 3 days: about 2.5 weeks, after decisions 1 to 3.
