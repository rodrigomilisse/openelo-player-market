# 09. The Kane rating chart has a jump

**Priority**: should (a labelling fix, not a data fix). **Effort**: about 1.5 h. **Where**: `frontend/web/site/player.js` (`renderSeason`), `pipeline/export.py` (history rows), `site.js` (`lineChart` moments).

## What was found

Kane's `history` (`harry-kane-132098.json`):

| date | player | clubRating | opponent |
|---|---|---|---|
| 2023-05-20 | 2,221 | 1,885 | Brentford (last Spurs match) |
| 2023-05-28 | 2,226 | 1,889 | Leeds |
| **2023-08-18** | 2,316 | **2,097** | Werder Bremen (first Bayern match) |

The club line steps from 1,889 to 2,097 because **it is a different club**: Kane left Tottenham for Bayern in August 2023. Bayern's own
club history (`clubs/bayern-munich-27.json`) is smooth there (largest step in six years: 28 points). So there is no season-reset artefact.
The page, however, calls the grey line "Bayern Munich" for every season (`series label: p.club.name`) and its readout says "Bayern Munich 1,889" for 2023-05.

## Fix

1. **Export the club per history point**: add `clubId`/`club` to each `history[i]` and `matches[i]` (the series rows already carry `team_id`).
2. **Chart**: where the club changes, draw a vertical "transfer" marker with the label ("Joined Bayern Munich") using the existing `moments` mechanism, and break the
   grey line there (separate path segments) so the step does not look like a rise of the same club. Colour the readout with the club of that date.
3. `renderSeason` summary: "went from X to Y; his club's from A to B" is wrong across a transfer. Use "his club's rating from A (Tottenham) to B (Bayern)" or restrict the comparison to the current club.
4. Fill `p.moments` from transfers automatically (`moments: []` is hard-coded in export today).

## Fast route
Without re-running: `finalize(docs)` can infer a club change when `matches[i].opponent` lists no overlap, but cleanly it needs `team_id` per row. Cheapest demo workaround: show the transfer marker only for known players using the series pickle's `team_id` column (`pipeline/candidate_series*.pkl`).

## Verify
Kane's chart shows a marker "Joined Bayern Munich" in Aug 2023 and the readout names the right club on both sides; a one-club player (e.g. a Bayern lifer) looks unchanged.
