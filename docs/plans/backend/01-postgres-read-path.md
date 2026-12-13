# 01. Serve ratings from Postgres instead of JSON files

Today: `export.py` writes about 17,000 JSON files (`rankings.json`, `players/<id>.json`, `clubs/<id>.json`, `leagues.json`, `week.json`,
`search.json`, `meta.json`) that are uploaded to S3; the browser downloads `rankings.json` (4.1 MB) and `search.json` (1.9 MB) on most pages.
Goal: the site reads the same information from an API over PostgreSQL, in two steps so nothing breaks.

## Step A: the same documents, served from Postgres (about 2 days)

Already built (main checkout, branch `claude/one-app-navigation`): `export.py --db` / `publish_dir.py` write every document to
`published_docs(path text primary key, body jsonb, published_at)`; `rating-service` serves `GET /data/<path>.json` from it (path-validated,
parameterised, `Cache-Control: max-age=300, private`); `infra/aws/compose.prod.yml` + `Caddyfile` route `/data/*` to it.

To do:
1. Bring those files into the branch that has the fixed exporter (demo-fixes/11), one `export.py`.
2. Publish atomically with a version: today `publish()` does `TRUNCATE` then `COPY` in one transaction, which is atomic for readers, but loses the previous day. Instead insert with `snapshot_id` and keep the last 7 (`published_docs(snapshot_id, path, body)`, view `current_docs` for the latest snapshot). Past weeks become permanent pages (`week-<date>`, build README).
3. `Cache-Control: public, max-age=300` plus an `ETag` equal to the snapshot id; `meta.json` short TTL (60 s) so a new snapshot is noticed quickly. CloudFront caches and compresses (Brotli/gzip: rankings 4.1 MB becomes about 700 KB).
4. CloudFront: add an origin for the API box (custom header `X-Origin-Secret`, as in the old distributions) and a `data/*` behaviour, but only in a **new test distribution** first.
5. Compare: a script fetches 500 random paths from S3 and from the API and diffs them (`jq -S`); must be identical.
6. Cut over: flip the behaviour on the demo distribution after the demo; S3 `data/` stays as fallback for 14 days.

Risks: one EC2 box serves all reads (CloudFront absorbs most); `body::text` is read as a whole document (4 MB for rankings, fine);
the exporter must run on the machine with the research data (the laptop), so for now it publishes over an SSH tunnel or a one-off `COPY` to the server DB (`psql ... \copy`).

## Step B: proper tables and paged endpoints (1 to 2 weeks)

Stop shipping a 4 MB list to every browser; let the server filter, sort and page. Keep Step A's documents as a compatibility layer until the frontend moves.

### Schema (Flyway in `rating-service`, `V1__ratings.sql`)

```sql
CREATE TABLE snapshot (snapshot_id bigserial PRIMARY KEY, as_of date NOT NULL UNIQUE, formula text NOT NULL,
                       generated_at timestamptz NOT NULL, published_at timestamptz, status text NOT NULL DEFAULT 'building');  -- immutable once 'published' (ADR-0018)
CREATE TABLE league (league_id text PRIMARY KEY, name text NOT NULL, country text, kind text NOT NULL);                -- 'domestic' | 'cup'
CREATE TABLE club (club_id text PRIMARY KEY, provider_id int NOT NULL UNIQUE, name text NOT NULL, league_id text REFERENCES league);
CREATE TABLE player (player_id text PRIMARY KEY, provider_id int NOT NULL UNIQUE, name text NOT NULL, short_name text,
                     position text, birth_date date, nationality text);                                              -- age is derived, never stored
CREATE TABLE club_rating (snapshot_id bigint REFERENCES snapshot, club_id text REFERENCES club, rating int NOT NULL,
                          week_change int, rank_world int, rank_league int, points int, PRIMARY KEY (snapshot_id, club_id));
CREATE TABLE player_rating (snapshot_id bigint REFERENCES snapshot, player_id text REFERENCES player, club_id text REFERENCES club,
                            rating int NOT NULL, week_change int, season_change int, active boolean NOT NULL,
                            rank_world int, rank_position int, rank_club int, parts jsonb NOT NULL,
                            PRIMARY KEY (snapshot_id, player_id));
CREATE TABLE rating_point (player_id text REFERENCES player, day date, rating int, club_id text, club_rating int,
                           PRIMARY KEY (player_id, day));                          -- append-only history, about 1.6 M rows
CREATE TABLE match_line (player_id text REFERENCES player, day date, opponent text, home boolean, goals_for int, goals_against int,
                         listed boolean, started boolean, minutes int, goals int, assists int, change int,
                         PRIMARY KEY (player_id, day));
CREATE INDEX ON player_rating (snapshot_id, rating DESC);  CREATE INDEX ON player_rating (snapshot_id, club_id);
CREATE INDEX player_search ON player USING gin (to_tsvector('simple', name));   -- plus pg_trgm for prefix search
```
Design rules: store **integers** for ratings (ADR-0018 exact/integer); store parts and text separately so copy fixes (demo-fixes/02, 03) do not need a re-rate;
`rating_point` and `match_line` are append-only facts; everything the exporter derives (`week`, ranks) belongs to a snapshot row.

### Endpoints (`/v1`, JSON, same field names as today's documents)

| Endpoint | Replaces | Notes |
|---|---|---|
| `GET /v1/meta` | `meta.json` | `asOf`, formula, counts, `source:"real"` (needed by the site guard) |
| `GET /v1/rankings?league=&position=&club=&minAge=&maxAge=&active=true&sort=rating&page=1&size=100` | `rankings.json` | keyset or offset paging; default active only |
| `GET /v1/players/{id}` | `players/<id>.json` | assembles parts, history, matches, neighbours, `club.base` (demo-fixes/02) |
| `GET /v1/clubs`, `GET /v1/clubs/{id}` | `clubs.json`, `clubs/<id>.json` | |
| `GET /v1/leagues` | `leagues.json` | domestic only (07) |
| `GET /v1/week` and `/v1/weeks/{date}` | `week.json`, `weeks/*` | |
| `GET /v1/search?q=&limit=8` | `search.json` | server-side prefix search; removes the 1.9 MB download |
| `GET /v1/players/{id}/history?from=` | | for the chart, optional |

Compatibility: `GET /data/<path>.json` keeps working and is generated from the tables by the same assemblers, so S3, Step A and Step B return identical bytes until the frontend moves.

### Frontend change
`api.js` gets `CONFIG.apiUrl`. If set, `getRankings(filters)` calls the paged endpoint and `search` calls `/v1/search`; if empty, current behaviour. `rankings.html` pages and filters on the server (also fixes the age and league filters, 06 and 07). `market` previews (`useMarketWorld`) need a reduced `/v1/rankings?size=300` list, not the whole world.

### Loader
Replace `publish()` with `load_snapshot(docs or computed frames)`: one transaction, insert snapshot row `status='building'`, bulk `COPY` into the tables, verify counts and invariants (every player has 5 parts, club and league ids exist), then `UPDATE snapshot SET status='published'`. Readers always read the latest `published` snapshot, so a half-loaded day is never visible.

## Daily job (P2)
```
01:00 UTC  fetch new results (API-Football with a licensed key, or research refresh)   -> ingestion DB
01:30      normalize + rate + export (incremental, `candidate_incremental.py` exists)    -> frames
02:30      load_snapshot -> verify -> publish; write `dividend_day` trigger row (03)
02:45      CloudFront invalidation of /data/meta.json and /data/week.json, heartbeat to monitoring
```
Run on a scheduled ECS task or the EC2 box via cron/systemd timer; the models need about 7 GB of RAM at peak on the owner's machine (see memory note: heavy jobs crash the laptop), so the daily job must **not** run on a 2 GB box: use a one-off larger instance (`c7g.xlarge` spot, a few minutes) or only the incremental path. Keep the full re-rate for a manual run.

## Tests
- Contract tests: JSON schema per document, generated from today's files; run against API and S3 in CI.
- Loader invariants as SQL checks; a golden snapshot of 50 players.
- Load test the player endpoint at 100 requests per second.

## Effort and cost
Step A 2 days; Step B 5 to 8 days including frontend paging. Storage about 1 GB. No new AWS service beyond what runs on the box.
