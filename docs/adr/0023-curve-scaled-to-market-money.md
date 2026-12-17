# ADR-0023: A curve scaled to the money in the market, and every mint credit to the dividend pool

- **Status**: Accepted (owner, 2026-12-17). Built in `market-service`; the constants are placeholders.
  Amends ADR-0009 (the share's own account no longer keeps credits), ADR-0010 decisions 1, 5 and 6
  (curve shape, rounding, where mint credits go), ADR-0019 decision 5 (now true in the code) and
  ADR-0021 decision "the curve shape and heat constants are the ones in the code".
- **Date**: 2026-12-17

## Context

Players are shown with a value on a real-world scale (a top player around 250M, an unheld one around
2M) so that new traders can read the market at a glance. Three questions came up.

1. **What value is shown.** The payout is per share and proportional to 2^(rating ÷ 96), fitted to
   Transfermarkt's slope at the same age (`docs/briefs/dividend-weights.md`). So the price per share is
   what tracks real-world ratios. Market cap (price × minted supply) does not: supply depends on how
   much a player was minted, and on a rising curve cap grows faster than price.
2. **What sets the level.** Payouts only fix the ratios between players: dividends hand back what
   buyers paid in, so doubling every price doubles every payout. The only nominal anchor is the curve,
   the price at which new parts can always be minted. More money in the market means more demand at
   every price, so on a fixed curve every player moves up it: on an affine curve, values grow with the
   square root of the money. Doubling the users would show about 1.4× every value.
3. **Fairness to latecomers.** On a fixed curve every new user mints higher than everyone before
   them. As the market grows, joining becomes worse and worse.

The code also had a bug. Since redemption was removed (ADR-0021), the base curve price of every mint,
about 91% of what a buyer pays, went to the share's own account, where nothing could ever pay it out.
Those credits left the market for good and never funded dividends.

## Decision

1. **Every credit paid to mint goes to the dividend pool.** The share's own account still issues the
   shares (its share balance is minus the supply), but it holds no credits. Money is conserved: the
   treasury's grants are the only source, and nothing destroys credits.

2. **One affine curve, its slope scaled by the money in the market.**

   ```
   price(position) = start + slope_ref × (credits_ref ÷ credits_in_market) × position
   ```

   - `credits_in_market` is every credit the treasury has issued and not taken back (wallets,
     escrow, the dividend pool), read live from the treasury's balance. Trading never changes it;
     only grants and withdrawals do, so the slope changes exactly when someone joins. With no money in
     the market yet it equals `credits_ref`.
   - `credits_ref` is one user's grant, so the curve works from the first user: alone, a user can put
     all of his grant into a star and push his value to 130M; the moment a second user joins, the
     slope halves, the star's value shows 66M, and the newcomer can mint him there.
   - The same share of the market's money on a player gives the same price at any size. Growth turns
     into more parts at the same price, not higher prices, so values keep one level and a latecomer
     joins on the same footing as an early user of a smaller market.
   - The start price does not scale: an unheld player always costs `start`.

3. **Heat per part is scaled by the same factor.** A bigger market mints more parts of a player for
   the same share of its money, so each part adds proportionally less heat.

4. **Rounding: once per order component, up when the buyer pays, down when the pool pays.** The slope
   is a fraction, so each component (base price, heat, fee) is summed exactly and rounded once.
   Splitting an order at the same moment costs at most one ledger unit more per component. This
   settles ADR-0010 open point 4 for the curve.

5. **Shown value = marginal price × 1,000,000**, the same number for every player (`Quoter.VALUE_PARTS`,
   `value` on `market/shares`, `valueParts` on `market/config`). It is a display convention: supply is
   not capped, because real supply grows with the market. Minted supply is shown beside it.

### Constants (placeholders until chosen)

| Constant | Value | Where |
|---|---|---|
| Sign-up grant | 10,000 credits | `openelo.play.start-credits` |
| `start` | 2 credits (shown as 2M) | `Curve.START` |
| `slope_ref` | 1 credit per part | `Curve.SLOPE_AT_REFERENCE` |
| `credits_ref` | 10,000 credits (one grant) | `openelo.curve.reference-credits` |
| Heat rate | 0.1% per part minted in 30 days, at the reference size | `Heat.HEAT_RATE_AT_REFERENCE` |

With N users, the slope is 1 ÷ N credits per part. A lone user's whole grant buys 128 parts of a fresh
player (with heat and the 10% fee) and takes him to 130M. In a market of N users, any player holding
the same share of all money shows the same value.

## Consequences

+ Values keep one level as the market grows; ratios come from payouts.
+ Latecomers are not priced out.
+ Every mint credit funds dividends, as ADR-0019 decision 5 intended.
+ The slope is computable by anyone from the treasury's balance and changes only when money joins or leaves.
− Each sign-up lowers every mint price slightly. A player's price holds only if new money actually
  comes in; accounts that sign up and never trade pull the level down.
− A newcomer can only pull a pumped price down by minting at the lower ceiling or by not buying from
  the pumper. Pushing a price below that needs short selling (ADR-0021 part B).
− A small market is jumpy: one user's grant is a large share of all money.
− Fake sign-ups both mint free money and flatten every curve. Sign-up must be protected either way.
− Order prices are no longer exact multiples of the price unit; rounding is per component.
− `Redeem` (unreachable since ADR-0021) would now pay out of an account that holds no credits. It is
  left for the ledger code and must not be re-enabled without a reserve.

## Alternatives considered

- **A fixed curve.** Simplest, but the level grows with the square root of the money, and latecomers
  mint ever higher.
- **Reading the money once a day, at the dividend payout.** Steadier quotes, but a newcomer would wait
  up to a day before a pumped price came down.
- **Tying a target value to a share of the money** (for example "2% of all credits puts a star at
  250M"). Equivalent in effect, but it hides the constant behind a guess about trader behaviour.
- **Exponential or flat-floor curves.** Exponential drifts one-for-one with money and is not exact in
  integers; a flat floor hands thousands of cheap star parts to the fastest buyers at listing.
- **A flat mint price.** Holds the level, but every popular player ends up at the same price.
- **A grant that shrinks as users join.** Holds the money, but treats latecomers worse.
- **A display index** (rescaling shown values). A label, not a market property.

## Open points

1. The constants above.
2. Reclaiming balances of long-inactive accounts into the dividend pool, so idle sign-ups do not pull
   the level down.
3. The practice reset creates credits today; make it neutral on money.
4. The site still shows the mint price; it should show `value` with minted supply beside it.
