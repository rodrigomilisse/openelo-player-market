# 07. Champions League and Europa League appear as leagues

**Priority**: should. **Effort**: about 2 h. **Where**: `pipeline/export.py` (`league_of`, `league_info`, `lgs`).

## What was found

Counts from the live export:
- `clubs.json`: 20 PL, 20 LaLiga, 20 Serie A, 18 Bundesliga, 18 Ligue 1, 18 Liga Portugal, 18 Pro League, 18 Super Lig, 18 Eredivisie, 12 Scottish,
  **17 "Europa League", 8 "Champions League"**, and 165 "Other".
- `rankings.json`: 697 players labelled Europa League and 326 Champions League = 1,023 (matches the audit).
- `leagues.json`: Champions League listed with rating 1,664, rank 6 of 12 (between Ligue 1 1,731 and Liga Portugal 1,644); Europa League 1,607 rank 9.

Cause: `league_of` is "the league where the club played most matches in its latest season", over **all** competitions. A club from a country
the site does not cover (Viking, Olympiacos, Slavia Prague, Salzburg, Shakhtar...) only has European fixtures, so the cup wins by default.
(Shelbourne is in "Other", not in a cup, contrary to the audit text.) The 165 "Other" clubs are clubs with no 2026 fixtures at all in a covered
competition: relegated clubs such as West Ham, Wolves and Wolfsburg appear there too.

## Fix

1. In `export.py` build `league_of` from **domestic leagues only** (the ten ids in `LEAGUE_NAME` minus CL/EL/UCOL). Clubs with domestic matches in the latest season keep their league.
2. Clubs without a domestic league in the latest season: try their most recent season with a domestic league (relegated West Ham keeps "Premier League" with a note `"lastSeen": 2025`), otherwise `"Other European"`.
3. Neutral label: `"Europe (other leagues)"`, not a league row. Exclude it, and CL/EL/UCOL, from `lgs` (the Leagues page and `leagues.json`) and from the rankings league filter (or show it under a separate "Other clubs" group below the table).
4. The league's strength rating (`mean of club ratings`) is a useful number for the 10 real leagues only.
5. Players' `league` and `leagueId` follow their club.

## Fast route
`finalize(docs)`: relabel clubs/players whose league is in {Champions League, Europa League, Conference League} to "Other"; drop those rows from `leagues.json`. (The relegated-club improvement needs the DB.)

## Verify
`leagues.json` lists exactly 10 leagues; no player or club has a cup name as `league`; West Ham and Wolves show Premier League or an explicit "Other" with a reason; the Leagues page order is England, Spain, Germany, Italy, France, then Portugal, Belgium, Turkey, Netherlands, Scotland.
