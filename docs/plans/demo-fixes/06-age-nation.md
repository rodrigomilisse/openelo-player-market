# 06. Age and nation are empty for every player

**Priority**: should. **Effort**: 1 h to hide; about half a day to fill. **Where**: `pipeline/export.py`, `pipeline/load_research.py`, `rankings.html`, `club.html`, `player.js`.

## What was found

`rankings.json`: `age` and `nation` are `null` for all 16,579 players (counter result `[(None, 16579)]`). `export.py` hard-codes
`"age": None, "nation": None` in the player doc, the rankings rows and the club squads. The Age column shows "–" and the "All ages" filter does nothing.

**The data exists.** The research store (`research/data/raw/openelo_research.sqlite3`, table `player`) has `date_of_birth` for
50,107 of 50,705 players and `citizenship` for 49,887. `load_research.py` copies only `player_id, name`, and the `players`
table (`schema.sql`) has no such columns.

## Option A: hide for the demo (1 h)
- In `rankings.html` hide the Age column and the age filter when every row has `age == null`; same for nation. In `player.js` the identity line already drops empty values (`.filter(Boolean)`), nothing to do there.
- Club squad tables: hide the Age column when all null.

## Option B: fill it (half a day, recommended if time allows)
1. `schema.sql`: add `birth_date date`, `nationality text` to `players` (nullable; migrations are `CREATE TABLE IF NOT EXISTS`, so add `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` in `db.create_schema`).
2. `load_research.py`: select `date_of_birth`, `citizenship` (first citizenship if the field holds several; check the separator) and write them.
3. `export.py`: `age = floor((as_of − birth_date) / 365.25)`, `nation` string. Store **age, not the birth date**, in the public JSON (privacy: less precise, and a changing number needs a daily recompute anyway). Fill `rankings.json`, `players/<id>.json`, `clubs/<id>.json` squad rows.
4. Frontend: the age filter buckets (`rankings.html`) get real values; verify "All ages" and each bucket.
5. Fast route for an existing export: `finalize(docs)` can add them by reading a small `{player_id: (birth, nation)}` file produced from the research DB, matching on the numeric suffix of the id (`harry-kane-132098`).

## Licence caveat
`load_research.py` says the store is "private use only" and derived from scraped data (ADR-0017 open point 1). Dates of birth and
nationality are personal data of real people. Decide before publishing: age is fine to show, a full birth date is not needed.

## Verify
`rankings.json`: more than 98% of players have an age between 15 and 45; Kane shows 33 (born 1993-07-28, as of Nov 2026); the age filter changes the list.
