# 03. "177.969 goals and 69.3651 assists ... per 90 minutes"

**Priority**: must. **Effort**: about 2 h. **Where**: `pipeline/export.py` (`parts_of`), `research/player_v2.py` (read only).

## What was found

`parts_of` builds the sentence from `p["window"]`, which is `Player.output_window`: tuples
`(minutes × importance, goals × importance × gf, assists × importance × gf)` over the last 50 listed matches
(`player_v2.py` ~line 551). So:
- `importance` is the match weight (Champions League 4, knockouts 8, top-league 4/3/2, else 1).
- `gf = 2 ** ((opp_rating − 1624) / 400)` (`goal_scaling="opp"`).
- The rating points are `(118.5 × goals_w + 59.25 × assists_w) / (minutes_w/90 + 5)`.

Kane: about 45 real goals × weights of 4 gives 177.969. The text calls these goals and says "per 90", but they are neither real
counts nor a rate. Fractions like 69.3651 are the weighting leaking through.

Second problem: the match rows of the same player doc show **0 assists** everywhere (`ingestion_nov.appearances` has
`sum(assists) = 0`, because `load_research.py` sets `assists = 0`), yet the parts claim 69 weighted assists. The series pickle was
computed on a store that did have assists. The text and the match list disagree, and anyone who adds up the match list will notice.

## Fix

1. Compute **real** counts for the text in the player loop of `export.py` (where `mine` and `matches` are available): goals,
   assists and minutes over the same 50 listed matches (`[m for m in matches if m["listed"]][-50:]`). Rate per 90 = `90 × goals / minutes`, one decimal.
2. New text: `"{g} goals and {a} assists in his last {k} matches ({r:.2f} goals per 90). Goals against stronger opponents and in bigger matches count more, and 5 scoreless matches are added so a few lucky minutes can't carry it."`
   Integers for counts, no more than 2 decimals for rates. Leave the formula unchanged.
3. **Resolve the assists source**: find which data the pickle used (`research/adhoc/candidate_series.py`, `pipeline/candidate_series*.pkl`).
   If assists exist only in that source, copy them into the appearances used for the match rows (so rows and text agree); if not,
   drop the word "assists" from the text for the demo and keep the points.
4. Add a round-trip assertion in `export.py`: the part value for goals is not asserted against the text (it is weighted), but
   assert `goals <= sum of m["goals"]` and that no figure in an explain string has more than 2 decimals (regex over all docs).

## Fast route for the demo
`finalize(docs)` (shared with 01, 07, 08) can rewrite the text from each doc's `matches` without recomputing models:
`goals = sum(m["goals"] for m in listed[-50:])`. It cannot recover assists if the match rows are zero, so use the "goals only" wording in that case.

## Verify
- No player doc contains `\d+\.\d{3,}` inside any `parts[*].explain`.
- Kane's text reads about "46 goals in his last 50 matches (0.9 per 90)"; spot-check three more players against the match list.
