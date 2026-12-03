# rating-service

Owns the catalog (players, teams, competitions, matches) and the published rating snapshots
(Spec §5). Today it is the **public read API** the site calls for everything about ratings; the
ratings themselves are computed by `research/publish_pg.py` until the exact integer port exists
(ADR-0018).

```
research store ─import-research─▶ Postgres schema research   (matches, line-ups, players, teams)
               ─publish_pg.py───▶ Postgres schema rating     (snapshot, team_match, player_rating)
                                          │
                                   rating-service ──▶ GET /meta /players /clubs /leagues /week /search
```

## Running

```
cd services/rating-service
DATABASE_URL_JDBC=jdbc:postgresql://localhost:5432/openelo DATABASE_USER=market DATABASE_PASSWORD=market \
OPENELO_CORS_ORIGINS=http://localhost:8000 ./mvnw spring-boot:run          # port 8082
```

It loads the newest complete snapshot into memory at start (about a second for 16,000 players)
and checks for a newer one every 10 minutes. Until a snapshot exists, every endpoint answers 503.

## Endpoints

The shapes are the site's data contract (`frontend/web/site/README.md`, "Data contract"). Ids are
`<slug>-<number>` (`harry-kane-132098`); only the number is used, so a renamed player keeps his links.

| Endpoint | Returns |
|---|---|
| `GET /meta` | `asOf`, `formula`, `source` (`research` or `real`), `newestMatch`, `generatedAt`, counts |
| `GET /players?league=&club=&position=&offset=&limit=` | the ranking: `{ asOf, total, players: [...] }` |
| `GET /players/{id}` | the player page: parts, ranks, history and matches over the last 365 days, neighbours |
| `GET /clubs?league=` | clubs by rating |
| `GET /clubs/{id}` | the club page: ranks, table, history, matches, squad |
| `GET /leagues` | leagues by average club rating, with their clubs and tables |
| `GET /week` | risers and fallers (from the top 2,000), top ten, clubs that moved, the matchday |
| `GET /search?q=&limit=` | up to 4 clubs, then players |

Responses are cacheable for 5 minutes and gzip-compressed (`/players` in full is about 0.9 MB).
CORS allows `GET` from `OPENELO_CORS_ORIGINS` only.

## `source` is a guard, not a label

A snapshot built from the research store says `source: "research"`: that data is scraped and its
licence is unsettled (ADR-0017 open point 1). The site treats anything but `"real"` as
non-publishable and stays `noindex`. Only a snapshot built from licensed ingestion may say `"real"`;
nothing in this service sets it.

## Tests

```
createdb rating_test
RATING_TEST_DATABASE_URL=jdbc:postgresql://localhost:5432/rating_test ./mvnw test   # drops and recreates schemas research and rating there
```

Without `RATING_TEST_DATABASE_URL` only the unit tests run.
