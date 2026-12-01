# ADR-0020: dividend-service: daily payouts from one pool, settled through an index

- **Status**: Proposed (plan for the beta). Builds on ADR-0019 (one pool, Elo weights)
  and adopts its leaning "daily payout with a dividend index". Nothing here is built yet.
- **Date**: 2026-12-01

## Context

ADR-0019 decides what a dividend is: a fixed fraction of one market-wide pool, split
across every share held by the weight `10^(rating ÷ S)` of its player. It leaves open
how often payouts run, who computes them, and how they reach balances. ADR-0001 puts
the money core (ledger, wallets, trading) in `market-service` and says dividends are
computed elsewhere: `dividend-service` computes a payout plan, and `market-service`
applies it idempotently.

The frontend already shows everything a dividend engine has to serve (`FEATURES.md`,
"Dividends"): the pool's balance, the drain, today's payout, the total weight held,
the next payout time, a projection per position, payouts per user and per position.

Two facts shape the design:

- Holdings change all the time. Paying every holder every day as a ledger posting
  is one posting per holder per day, most of them tiny, and every one of them must
  be read back to compute balances.
- Ratings are published once a day (rating-service snapshot, ADR-0018), so a daily
  payout has exactly one rating to use.

## Decision

### Proposed

1. **One payout a day, at 00:00 UTC, by that day's rating snapshot.** The payout of
   day `d` uses the rating snapshot published for `d` (the ratings after every match
   that finished before `d`). If no snapshot exists for `d` by 00:30 UTC, the payout
   waits; it is never computed from an older snapshot without a new rule saying so.
   Holding 10 days collects 10 payouts, so there are no periods, no rating averages
   and no eligibility windows.

2. **The amount paid is a fixed fraction of the pool.** `payout(d) = floor(pool(d) × r)`,
   with `r` the daily drain (ADR-0019 decision 6). About 0.35% a day is roughly 10% a
   month. `pool(d)` is the dividend pool account's balance at 00:00 UTC, read from the
   ledger.

3. **A per-player dividend index, not per-holder postings.** Each day
   dividend-service computes, for every player `p` with shares held:

   ```
   W(d)          = Σ_p weight(p, d) × held(p, d)              total weight held
   perShare(p,d) = floor(payout(d) × weight(p, d) ÷ W(d))      credits per share, in the smallest unit
   index(p, d)   = index(p, d − 1) + perShare(p, d)
   ```

   `held(p, d)` counts every share outside the pool: available and escrowed. The
   index only ever grows. What is lost to `floor` stays in the pool (no rounding money
   leaves it).

4. **market-service settles lazily, by the index.** A holder's unpaid dividends on a
   player are `shares × (index_now − index_at_last_settlement)`. market-service
   settles them, as one ledger posting from the pool to the wallet, whenever the
   holder's balance in that player changes (mint, redeem, trade, order placed or
   cancelled) and when the user claims. Settlement happens inside the same database
   transaction as the balance change, so a share never earns for two owners. This is
   the reward-per-token pattern of staking contracts. Escrowed shares earn for the
   order's owner.

   The pool's balance minus what holders are owed but have not claimed is what the
   next payout drains. So market-service also keeps `owed(d)`, the sum of each day's
   payout, and `payout(d)` is computed from `pool − (owed − settled)`.

5. **Weights are exact integers.** `weight(p) = 2^(rating ÷ 120)` (ADR-0019 Notes),
   computed as an integer shift plus a published 120-entry table for the fraction, in
   a fixed unit (`2^40`). This makes every number bit-reproducible in Java and in the
   public reference. It fixes S at about 400; ADR-0019 open point 2 is closed by this
   unless the owner prefers S = 500 (then the table has 150 entries).

6. **Ownership and data.**

   | Data | Owner | Where |
   |---|---|---|
   | Ratings, daily snapshot | rating-service | `rating.snapshot`, `rating.player_rating` |
   | Holdings, pool balance, settlements | market-service | ledger, `dividend_settlements` |
   | Payout plan per day (`payout`, `W`, per player `weight`, `held`, `perShare`, `index`) | dividend-service | `dividend.payout_run`, `dividend.player_index` |

   dividend-service does not touch balances. It reads holdings through
   market-service's read API (`GET /internal/holdings?asOf=`, one row per player:
   shares held), reads ratings from rating-service, and writes its own schema.

7. **The handoff is an event, applied idempotently.** When a day's plan is ready,
   dividend-service publishes `dividend.index.published` (day, payout, per-player
   index increments). market-service stores the increments in `dividend_index`
   (primary key: day and player), and the `owed` total moves with it. Re-delivering
   the event does nothing (ADR-0001 decision 4). Until Kafka is in place (ADR-0001),
   market-service pulls the plan over HTTP from dividend-service on a schedule, using
   the day as the idempotency key.

8. **Holdings are counted at 00:00 UTC.** The holdings read is "as of" the payout
   instant: market-service answers from postings with `created_at < 00:00 UTC`, so a
   trade a second after midnight does not change that day's split.

### Read endpoints (all public, no auth, except the per-user ones)

| Endpoint | Service | Serves |
|---|---|---|
| `GET /dividends/pool` | dividend-service | `balance`, `owedUnclaimed`, `drainPerDay`, `lastPayout`, `nextPayoutAt`, `totalWeightHeld` |
| `GET /dividends/rates` | dividend-service | per player: `weight`, `perShareLastPayout`, `perShareProjected` (the tote board, ADR-0019 decision 4) |
| `GET /dividends/rates/{playerId}` | dividend-service | one player, plus the last 30 days of `perShare` |
| `GET /dividends/history?days=` | dividend-service | one row per payout: day, amount, total weight, snapshot used |
| `POST /dividends/projection` | dividend-service | body: positions `{ playerId: shares }`; the next payout if ratings stay as they are, per position and total, the reader's share of held weight, and a range for ±14 rating points |
| `GET /me/dividends` | market-service | per position: paid, unclaimed; total paid |
| `POST /me/dividends/claim` | market-service | settles every unclaimed dividend now (idempotency key, ADR-0004) |

The projection is a read endpoint even though it uses `POST`: the body is a list of
positions, which can be too long for a query string. It changes nothing.

### Build order for the beta

1. Integer weight table and `weight()` in a small shared module, with the reference
   values tested against `research/` (Python) and Java.
2. dividend-service skeleton (Spring Boot, same stack as market-service), schema
   `dividend`, the daily job and the read endpoints over a fake holdings source.
3. market-service: `dividend_index`, settlement inside balance changes, `GET /internal/holdings`,
   `GET /me/dividends`, claim.
4. Wire the two over HTTP pull; switch to Kafka with the rest of the outbox work.
5. Remove `simulatePayout()` from the site; the Dividends and Portfolio pages read the
   endpoints above.

## Consequences

+ One posting per holder only when something happens to his position, not every day.
+ Payouts can never exceed the pool: every payout is a fraction of what is in it,
  and every rounding stays in it.
+ Every number is reproducible from public data: the snapshot, the holdings totals
  per player (published daily), the table and the formula.
+ dividend-service has no access to money; a bug in it can mis-split a day but
  cannot move a credit by itself.
− market-service must settle dividends inside every balance change, which touches
  the mint, redeem, trade and order paths.
− Users see "unclaimed" dividends that are not yet ledger balances; the UI must show
  both.
− Daily granularity: a share bought at 23:59 earns the next payout in full. Accepted:
  heat and fees make this unprofitable to game, and the amounts are small.

## Alternatives considered

- **Post every holder's payout every day**: simplest to reason about, but one posting
  per holder per day grows the ledger and the balance projection without bound.
- **Weekly or monthly payouts with time-weighted holdings**: needs averaging rules and
  eligibility windows; daily payouts make both unnecessary.
- **dividend-service posting to the ledger directly**: breaks ADR-0001's rule that the
  ledger has one owner.
- **Floating-point weights**: not bit-reproducible across languages.

## Open points

1. **The drain rate `r`** (ADR-0019 open point 2).
2. **S**: decision 5 fixes it at about 400 unless the owner chooses 500.
3. **Retired players** (ADR-0019 open point 4): with no rule, their weight slides
   with their rating and they keep earning a little.
4. **The stake split** (ADR-0019 open point 1) decides how much of each mint funds the
   pool; dividend-service works either way.
5. **Short positions** (ADR-0021): a short seller owes the dividends of the shares he
   borrowed. Settlement charges them through the same index.
