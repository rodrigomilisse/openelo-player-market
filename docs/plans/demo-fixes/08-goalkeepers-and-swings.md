# 08. Goalkeepers look broken, and swings of ±1,000

**Priority**: should. **Effort**: about 3 h. **Where**: `pipeline/export.py`, `research/player_v2.py` (read), `rankings.html`.

## What was found

- Best keeper: Emiliano Martinez, rank #242, 2,034. Next: Raya #252, Donnarumma #280. 1,943 goalkeepers in total (about 12%), 20 with a season change beyond ±600.
- Marcelo Pitaluga (Livingston): rating **156**, season **-1,385**, rank 16,579 of 16,579. His doc has `parts: []`, 97 history points that
  end on **2023-12-14** at 1,502, and his last matches are all 0 minutes. Luca Unbehaun (FC Emmen) 427, season -1,033. Filip Stankovic +1,044.
- Tristen Alliet (a keeper) is also the +153 headline (fix 01).

So it is **not mainly about keepers**. Two separate mechanisms:

1. **Inactive players decay to the floor.** After `RETIRED_AFTER_DAYS` (300) without being listed, the rating slides to `REPLACEMENT` (1,250) over
   `DECAY_DAYS` (365), and then selection and other terms push it lower. Pitaluga left Manchester City in 2023 for a club the data stops
   covering, and the export still publishes him with the decayed number at the as-of date, while `season` is computed as
   `rating − history[0].rating` (end value minus first value, 4 years apart). Because the history stops in 2023, `parts` is empty
   (`PARTS` has no entry for the as-of day). He is one of many (5,042 players are in clubs labelled "Other").
2. **Real first-start jumps** for players with a long bench spell, large for keepers because a keeper starts every match or none.

For keepers the formula has `gk_reference=True` and no goal points, so the equation has "Goals +0" and the keeper's spread is selection-driven.

## Fix

1. **Define "active"** in one place: at least one listed match in the last 365 days at a covered club. Inactive players: keep the doc (links must work),
   but exclude them from `rankings.json` rows, `search.json` leaders, the "world rank" denominators and the week lists, or flag
   `"active": false` and let the frontend hide them by default with a "Show inactive" toggle.
2. `season` = change over the **last 365 days** (rating now minus rating on the as-of date minus one year; if the history starts later, minus the first point),
   not since the first history point. Cap the number shown at ±400 and label as "since first match" when the history is shorter than a year.
3. `parts` must never be empty: when `PARTS` has no entry for the final day use the last available day's parts and a note, or skip the doc.
4. Keepers: for the demo keep them in the table but add a position filter default that works (Rankings has a position filter: confirm "Goalkeeper" is there), and check the top 300 by position for a sanity pass.
   Longer term: a position-aware normalisation is **a downstream layer** (Spec §1: never modify the raw number).
5. Sanity assertions at the end of export: no active player below 800; no |season| above 500 among active players; every doc has 5 parts.

## Fast route
`finalize(docs)`: compute `active` from `matches[-1].date`, drop inactive from the rankings list, recompute `season` from `history`, and delete or fill empty-parts docs.

## Verify
Rankings bottom 20 are active players with plausible ratings (1,000+); Pitaluga is hidden or shown as inactive with "Last match Dec 2023"; no page with an empty equation; the keeper list tops out at the same names with the same numbers.
