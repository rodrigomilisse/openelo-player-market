# 02. Club number differs on the player page (1,958 vs 2,111)

**Priority**: must. **Effort**: about 3 h. **Where**: `frontend/web/site/player.js`, `pipeline/export.py` (`clubs.json`, `meta.json`, explain text).

## What was found

Live Harry Kane (`players/harry-kane-132098.json`), rating 2,467:
- `parts[0]` (club) = **1,958**; selection +95; goals +246; national +168; absence 0. Sum 2,467.
- `club.rating` = **2,111** (Bayern, from `clubs.json`), and the stage line says "Bayern Munich's 2,111, plus +356".
- Arsenal in `clubs.json`: 2,146.

Cause: the candidate formula sets `team_weight = 0.7` (`research/candidate.py`, `CANDIDATE_PLAYER`) and `team_anchor = 1600`
(`player_v2.py` line 104). A player's level starts at `anchor + 0.7 × (club − anchor)`. For Bayern: 1600 + 0.7 × 511 = 1,958 (checks out
to the point; the anchor 1,600 matches the 1,958). The export deliberately keeps this (`parts_of`: "the club term as the formula sets it").
The page then mixes both numbers:

1. `renderTransfer` (player.js ~line 140) computes `projected = club.rating + selection + rest`, using the **unshrunk** club rating.
   Moving to Arsenal (2,146) gives +188 against the shrunk 1,958, although Arsenal is only 35 above Bayern. With the shrink
   it is 0.7 × 35 = +24.
2. `stage-rating` text and the club page show the raw 2,111.
3. The club part's explain text says "His club's rating after its last match", which is not true of 1,958.

## Fix (recommended: keep the formula, make the page honest and consistent)

1. **Export the rule**: add `"clubWeight": 0.7, "clubAnchor": 1600` to `meta.json` (read them from the variant, never hard-code
   twice) and add `"base": round(1600 + 0.7*(rating-1600))` to each entry of `clubs.json`.
2. **Transfer box**: `projected = clubBase(target) + selection + rest`, where `clubBase` = `anchor + weight × (rating − anchor)`;
   the summary line says "Arsenal 2,146, counted at 1,982".
3. **Club part text** (`parts_of` in export): "Bayern Munich is rated 2,111. A player starts from 70% of the distance between his club and the average club (1,600): 1,958."
4. **Stage line**: `1,958 from Bayern Munich's 2,111, plus +509 he adds himself` (use `parts[0].value`, not `club.rating`).
   Check the sum: 2,467 - 1,958 = 509.
5. Leave the club page and rankings as they are (club ratings are club ratings).

Alternative considered and rejected for the demo: show 2,111 as the club part and add a sixth negative part "Pull toward average -153".
It adds a row to every player page and changes the part order everything else depends on.

## Verify
- Kane: stage line, equation and "how it works" all show 1,958; the 2,111 appears only as "Bayern's rating".
- Move Kane to Arsenal: change is about +24, not +188. Move to a club at 1,600: change is 0 plus selection differences.
- Unit check in export: for 20 random players `parts[0].value == round(anchor + w*(club.rating - anchor))` within 1 point (the club series is as of the player's last match, so allow ±3).
