# 01. Home headline: "Matchday 1 · Tristen Alliet climbs +153"

**Priority**: must. **Effort**: about 3 h. **Where**: `pipeline/export.py`, `pipeline/load_research.py`, `frontend/web/site/index.html`.

## What was found

Live `week.json`: `matchday: 1`, story "Tristen Alliet climbs 153 this week", rated 1,259, #15,554 of 16,579.

Two independent causes:

1. **The top mover is chosen from everybody.** `export.py` sorts all players by `_week` and takes the first
   (`movers = sorted(ranked, key=lambda d: -d["_week"])`, around line 393). The only guard is `ACTIVE_DAYS`/`GAP_DAYS`.
   Alliet's doc shows why that is not enough: three unused-substitute rows (0 minutes), then on 2026-11-22 his first
   90 minutes, rating 1,106 to 1,259 (+153) in a single match. His selection term is -233, so his first start releases it
   at once. It is a real number but a poor headline.
2. **`matchday` is always 1.** `load_research.py` writes `round = "Regular Season - 1"` for every league fixture
   (`games.stage.map(ROUND) + " - 1"`). The database confirms it: the only rounds are `Regular Season - 1`, `Group Stage - 1`,
   `Round of 16`, `Final`. `export.py` reads the trailing number (line ~392) and gets 1. The 2026 season has 1,214 real fixtures,
   so the real matchday is roughly 12 in the big leagues.

Also: `recompute_week()` (used by `publish_dir.py` on an existing export) builds its own copy of the story, so a fix in one
place alone leaves the other path wrong.

## Fix

### A. Real matchday (loader or exporter, pick the exporter)
- In `export.py`, do not parse `round`. Compute `matchday = median(table[t]["played"])` over the clubs of the five biggest
  leagues in the latest season (the `table` dict already exists). With 12 matches played this gives 12.
- Keep `round` parsing only as a fallback when a real provider round exists (API-Football path).
- Optional, later: make `load_research.py` write the real round (nth match of each team in the league-season). It
  helps the API-Football-shaped schema, but it is not needed for the demo.

### B. Choose the story from players who deserve it
Define one function `eligible_mover(doc)` and use it everywhere (`export.py` main, `recompute_week`):
- in the top 1,000 by rating, **or** at least 10 rated appearances with at least 450 minutes in the last 365 days;
- at least 2 matches with minutes in the last 30 days (a first start after a long bench spell is not "this week");
- `|change| <= 100` for the story only (risers/fallers lists may show more, with the same eligibility).
Headline = highest eligible riser. If none qualifies, fall back to the existing "top-rated player" story.
Title wording: `"{name} climbs +{n} this week"` (the sign is missing today; the page also prints `+153` as a big number).

### C. Front end guard
`index.html` lines ~98-103 print `Matchday ${w.matchday}`. If `matchday` is null or less than 2, show `Week of {longDate(asOf)}` instead.

## Fast route for the demo (no re-run of the models)
Add a `finalize(docs)` function (shared with fixes 03, 07, 08) that reads an export directory, rewrites `week.json` using
`rankings.json` + `players/*.json`, and writes it back. Then `aws s3 cp week.json s3://openelo-player-market-site-v2-b5a937/data/`
and invalidate `/data/week.json` (owner runs it).

## Verify
- `week.json.matchday` is between 10 and 14; story player is in the top 1,000 or has 10+ appearances.
- `risers` and `fallers` contain no player with fewer than 2 matches in the last 30 days.
- Home page shows no "Matchday 1".
