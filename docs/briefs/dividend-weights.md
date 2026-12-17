# Brief: dividend weights from the published ratings

2026-12-01. Answers ADR-0019 open points 2 (S) and 5 (concentration check), and
raises a blocker on open point 4 (retired players). Figures from the published
candidate, OpenElo beta 0.2, as of 2026-11-24 (16,579 players), joined to the
research store by Transfermarkt id. Reproduce with
`research/adhoc/dividend_weights.py <rankings.json>`.

## Decided

> **Amended by ADR-0023 decision 9 (2026-12-17):** the weight is now 2^(rating ÷ 128). With
> mint prices proportional to money, the spread of the weights sets each player's share of the
> market, and the spread in point 2 below matches Transfermarkt between S ≈ 370 and 440 (divisors 110 to 130), not at 320.

**Weight = 2^(rating ÷ 96), the same as 10^(rating ÷ S) with S ≈ 319.**
S is taken from the market: across outfield players aged 22–30 in the listed
leagues (5,071 players), Transfermarkt value rises 10× per 315 rating points
(regression; correlation 0.80), or per 329 points by the medians of 50-point
bins. In words: a player's weight doubles every 96 points.

- Base 2 with an integer divisor can be computed exactly: an integer shift
  plus a published table for the fraction (ADR-0019 Notes).
- This is below ADR-0019's 400–500 range, so ADR-0019 decision 3 is to be
  amended. The rest of ADR-0019 stands: one pool; a share's payout = payout ×
  weight ÷ the total weight held; a fixed fraction of the pool paid daily
  through a dividend index; no promised multiples.

## What we learned

**1. S must be set against the published formula, not a research table.** The
research player table (`adhoc/player_table.py`) is on a much wider scale (Kane
3,023 against 2,467 published). The same S gives very different payouts on the
two. Any change to the formula that widens or narrows the spread changes how
the pool is shared. So S is fixed per formula version and re-measured when the
formula changes.

**2. How the payout is shared at S ≈ 320.** Active outfield players in the
listed leagues (5,017 players, median rating 1,696), one share held per player:

| | S = 320 (decided) | S = 400 | S = 500 | Transfermarkt value |
|---|---|---|---|---|
| Top 1% of players get | 24% | 15% | 10% | 13% |
| Top 10% get | 62% | 49% | 38% | 54% |
| Kane against the median player | 257× | 85× | 35× | |
| Kane against a Braga regular (Horta, 1,948) | 42× | 20× | 11× | |
| 10th percentile against the median | 0.19× | 0.26× | 0.34× | |
| Breakeven rating (share earns its price back at equal prices) | 1,852 (80th pct) | 1,818 (74th) | 1,792 (70th) | |
| Breakeven if holdings follow Transfermarkt value | 2,079 (97th) | 2,052 (96th) | 2,028 (95th) | |
| Payout error from a 50-point group bias | 43% | 33% | 26% | |

- **The slope and the concentration disagree.** Per rating point, the market is
  as steep as S ≈ 320. But the weights at S ≈ 320 are more top-heavy than
  Transfermarkt values, mostly at the very top: the market discounts older stars
  (Kane €60m at 33), and ratings near the top are close together. Values are a
  stock and include age and potential; weights are a flow. Watch this once
  trading starts.
- **Rating errors grow fastest at this S.** A group-wide bias of 50 points moves
  that group's payout by 43%. The group biases in `research/NEXT.md` (clubs
  ranked 11–40, second-tier European leagues, the coach term) matter more
  under this decision and should be fixed before money settles on the rating.
- **Crowding corrects itself at any S.** If money follows Transfermarkt values,
  only the top 3% earn more than they paid, and new money moves down the
  table.

**3. Blocker: the published list still pays players who no longer play.** The
Spec's decay rule for retired and inactive players is not in beta 0.2.
- 4,068 rated players have no covered appearance since July 2024. Examples:
  Benzema #16 (2,280, still at Real Madrid in the list, last match June 2023),
  Insigne #77, Kroos #184, Dani Alves #236, Piqué, Agüero.
- With one share held per player, they would take 11% of every payout at
  S = 320. Players with no covered appearance since July 2025 would take 18%.
- Proposal: a player earns only after a covered squad appearance within a fixed,
  public window (for example 180 days). Outside it his weight is 0, his rating
  decays by the Spec's rule, and his part of each payout stays in the pool.
  This settles ADR-0019 open point 4.

**4. Other checks on beta 0.2**
- Keepers' median rating is 1,311 against 1,587 for outfield players. At S ≈ 320
  a typical keeper share earns about a seventh of a typical outfield share. This
  is a whole-position effect; decide whether it is intended (NEXT.md principle:
  no systematic mispricing by group).
- Some club assignments look wrong (Rodri at Barcelona, Cucurella at Real
  Madrid, and the stale players above at clubs they left years ago).
- The code that produced beta 0.2 is not on any branch; `pipeline/export.py`
  on master still says beta 0.1. The decided S belongs to beta 0.2.

## Next

1. Amend ADR-0019 decision 3 (S ≈ 319 as 2^(rating ÷ 96)) and open point 4
   (activity window).
2. Add the activity window and decay to the rating export before any payout.
3. Commit the beta 0.2 code and check the club assignments.
4. Re-run `adhoc/dividend_weights.py` after every formula version, and
   re-measure S if the Transfermarkt slope moves.
