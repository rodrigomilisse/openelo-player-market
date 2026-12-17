# ADR-0023: Mint prices proportional to each player's share of the money in the market

- **Status**: Accepted (owner, 2026-12-17). Built in `market-service`; the constants are placeholders.
  Replaces the bonding curve of ADR-0009 and ADR-0010 decision 1 (shape), amends ADR-0010 decisions
  5 and 6 (rounding, where mint credits go) ADR-0019 decision 5 (now true in the code), the dividend weight of
  `docs/briefs/dividend-weights.md` (decision 9), and replaces ADR-0021's "the curve shape and heat constants are the ones in the code".
- **Date**: 2026-12-17

## Context

Players are shown with values on a real-world scale so that new traders can read the market. The
owner's goal: values that are a player's share of one fixed total, so that a single user who splits
his money in proportion to Transfermarkt values (doubled, since those have not kept up) reproduces
them, at any number of users.

Fixed and scaled affine curves were tried first. On any affine curve the money spent grows with the
price squared, so value grows with the square root of a player's share of money: a lone user going
all in on one player reached 130M, not the whole market, and splitting money in proportion to
Transfermarkt compressed values toward each other. A fixed curve also let the level rise with the
money in the market, and every newcomer minted higher than everyone before him.

The code also had a bug: since redemption was removed (ADR-0021), the base price of every mint
(about 91% of what a buyer pays) went to the share's own account, where nothing could pay it out.

## Decision

1. **Every credit paid to mint goes to the dividend pool.** The share's own account only issues
   parts (its share balance is minus the supply). Money is conserved.

2. **A player's value is his share of the money in the market × a fixed total.**

   ```
   value = TOTAL_VALUE × money in the player ÷ money in all players
   part price = WHOLE_PRICE × money in the player ÷ money in all players   (never below the floor)
   ```

   - A player who holds all the money is worth the whole market; one who holds 1% is worth 1% of it.
   - The values of all players sum to the total at any number of users. More money changes how the
     total is shared, not its size.
   - A player nobody backs sits on the floor.

3. **The reference is the last payout.** Each dividend run records a snapshot: the money in every
   player that has any, and the total (`market_snapshots`, `player_money`). Until the next payout, a
   player's mint price reads his snapshot money, everyone else's snapshot money, and the base credits
   minted into him since. Only his own minting moves his price during the day, so mints of different
   players never wait on each other, and a newcomer sees yesterday's prices until he invests; his money
   counts against everyone else at the next payout. Before the first snapshot there is no reference,
   so everyone else's money is read live.

   A switch, `openelo.market.live-prices`, reads everyone else's money live all the time instead: their
   snapshot money plus what was minted into them since, so every mint moves every price at once. It is
   on while the owner tests the market and is to be turned off for payout-referenced prices. Money still
   leaves only at a payout either way.

4. **Money leaves through resting sells.** A player's money in a snapshot is his previous money plus
   what was minted into him since. Where holders rest a sell below his mint price, his money is cut to
   the amount that prices him at that sell against everyone else's money. A flop's value falls as soon
   as holders resell him cheaply; the market does not have to outgrow him. When several players are cut
   at once, each is cut against the others before theirs, so they land slightly above their asks.

5. **The shown value comes from the cheapest resting sell**: the next part on the curve, or a holder's
   ask below it, × (TOTAL_VALUE ÷ WHOLE_PRICE).

6. **Parts are the integral of 1 ÷ price.** Paying the base credits from x₀ to x₁ since the snapshot
   buys

   ```
   below the floor:  (x₁ − x₀) ÷ floor
   above it:         (x₁ − x₀ + others × ln((own + x₁) ÷ (own + x₀))) ÷ WHOLE_PRICE
   ```

   so splitting an order at the same moment buys the same parts (to a unit or two of rounding). A
   quote for n parts is the fewest base credits that buy at least n. The logarithm is computed in
   `BigDecimal` at a fixed 40-digit precision, so every server computes the same number.

7. **Heat in money terms.** A player's heat is (credits minted into him in the last 30 days ÷ the
   money in the market) ÷ 5: minting 5% of the market's money into one player adds 1%. It builds
   within an order; the market's money is counted with the order in it, so a tiny market is not all
   heat, and splitting an order can only cost more. The mint fee stays 10% of the base price.

8. **Rounding: up when the buyer pays.** The P2P tick is one ledger unit, because part prices span
   1 : 32,000 between the floor and the whole market; the 5% taker fee is rounded up instead of
   prices being forced onto a step that keeps it whole.

9. **Dividend weight 2^(rating ÷ 128).** With prices proportional to money, a player's share of the
   market settles where his part earns the same yield as everyone else's: his share of the money
   follows his share of the dividend weight held. So the weight's spread, not its slope per rating
   point among prime-age players, is what has to match Transfermarkt. The brief measured both: the
   slope fits a divisor of 96, but at 96 the top 1% of players take 24% of the weight against 13% of
   Transfermarkt value, and the top 10% take 62% against 54%. Its table puts 13% at a divisor of about
   130 and 54% at about 110; 128 sits near the first and keeps an integer divisor. With the top 1% at
   about 13%, each of the top 50 of 5,000 holds about 0.26% of the market, about 210M at 80B.

### Constants (placeholders until chosen)

| Constant | Value | Where |
|---|---|---|
| Sign-up grant | 10,000 credits | `openelo.play.start-credits` |
| Whole-market part price | 320 credits | `MarketValue.WHOLE_PRICE` |
| Total value of the market | 80,000,000,000 | `openelo.market.total-value` |
| Floor part price | 0.01 credits | `MarketValue.FLOOR_PRICE` |
| Shown value of one ledger unit of part price | 250,000 | derived |
| Floor value | 2,500,000 | derived |
| Dividend weight | 2^(rating ÷ 128) | `openelo.dividends.rating-scale` |
| Live prices | on (testing) | `openelo.market.live-prices` |
| Heat | 1% per 5% of the market's money minted in 30 days | `Heat` |

A lone user's 10,000 credits buy 31.25 parts of the whole market. If he splits them across players,
each player's value after the next payout is exactly his share of those credits × 80B.

## Consequences

+ Values are directly proportional to money, and their total never moves.
+ Latecomers are not priced out: a part's price depends on shares, not on how much money came before.
+ Mints of different players are independent within a day.
+ Every mint credit funds dividends.
− Values move once a day for everyone, at the payout, when shares are recomputed.
− Before the first payout, prices read the live money; the first part ever minted costs a whole part.
− Mint prices are frozen against everyone else for a day: a player can look cheap all day while money
  pours into others, until the payout.
− A mint committed during a payout, but dated before it, can be missed by the snapshot.
− Mints from before this change carry no player and base price, so they hold no money.
− `Redeem` (unreachable since ADR-0021) would pay out of an account that holds no credits; it must not
  be re-enabled without a reserve.

## Alternatives considered

- **A fixed affine curve.** Value ∝ √(money); the level rises with money; latecomers mint higher.
- **An affine curve scaled by the money in the market.** Fixes the level, still ∝ √(share).
- **Exponential or flat-floor curves.** Exponential drifts with money; a flat floor hands cheap star
  parts to the fastest buyers at listing.
- **Live money instead of the payout reference.** Every mint would move every price, and all mints
  would have to run one at a time.
- **Padding users to seed the market.** They would hold parts and collect dividends from real users,
  and the platform holds nothing (ADR-0010). A virtual seed in the formula is the alternative if a seed
  is wanted later.

## Open points

1. The constants above, and the total value (twice Transfermarkt's total for the listed players).
2. A seed for launch, if one is wanted (virtual money per player, equal or by rating weight).
3. The site still shows the mint price; it should show `value` with the supply beside it.
4. The practice reset and the frontend still assume 1,000 credits.
