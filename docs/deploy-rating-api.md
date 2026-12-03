# Deploying the new rating-service (rating-api) on the EC2 box

The old service (`rating-service` in `compose.prod.yml`) serves pre-exported JSON from `/data/*`. The new one
(`services/rating-service`) is a REST API over the database `openelo` (schemas `research`, `rating`). They run
side by side; nothing the live site uses changes until the site is pointed at `/ratings`.

Region eu-north-1, instance `openelo-origin` (t4g.small, 2 GB). Nothing here needs a public database port.

## What it needs

| Thing | Value |
|---|---|
| Database | `openelo` on the box's Postgres, schemas `research` and `rating`, loaded by `infra/aws/migrate-research.sh` (or restored from a dump of those two schemas) |
| DB role | `rating_reader`, SELECT only (below), password in SSM `/openelo/rating_reader_password` |
| Image | `openelo/rating-api:local`, built on the box from a jar (`services/rating-service/Dockerfile.run`) |
| Memory | `-Xmx448m`, container 640m (the snapshot is about 230 MB in memory; measured, see the smoke run in the PR notes) |
| Compose | `infra/aws/compose.rating-api.yml` as an override of `compose.prod.yml` |
| Route | `infra/aws/Caddyfile.rating-api`: `/ratings/*` to the service, prefix stripped |

## 1. Read-only role (once)

```sql
-- as the Postgres superuser, in the database openelo
CREATE ROLE rating_reader LOGIN PASSWORD '<from SSM>';
GRANT CONNECT ON DATABASE openelo TO rating_reader;
GRANT USAGE ON SCHEMA research, rating TO rating_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA research, rating TO rating_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA research, rating GRANT SELECT ON TABLES TO rating_reader;
```

Run `ANALYZE rating.player_rating; ANALYZE rating.team_match;` after every load, or the start-up query plans badly.

## 2. Build and start (no change to the live path)

```bash
cd services/rating-service && ./mvnw -DskipTests package
cp target/rating-service-*.jar rating-service.jar         # next to Dockerfile.run, then ship both to the box
docker build -f Dockerfile.run -t openelo/rating-api:local .
docker compose -f compose.prod.yml -f compose.rating-api.yml --env-file .env up -d rating-api
docker compose logs rating-api | grep catalog               # "catalog: snapshot N as of ..., M players"
docker exec <caddy> wget -qO- http://rating-api:8082/meta   # from inside the network
```

Add the Caddy block, `docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile`, then
`curl -H "X-Origin-Secret: …" http://localhost/ratings/meta` on the box.

## 3. Switch the site (needs the owner)

1. CloudFront: add a behavior `ratings/*` to the same EC2 origin as `data/*` (same origin-secret header, caching off or
   5 minutes: the service sends `Cache-Control: public, max-age=300`).
2. Set `ratingsApi` in `frontend/web/site/config.js` to `https://<distribution>/ratings`, preview build, check, then
   the owner deploys. (The guarded build rules in `CLAUDE.md` apply: this document does not authorise a deploy.)
3. Once nothing fetches `/data/*` any more, remove the old `rating-service` and its Caddy route.

## Rollback

`docker compose -f compose.prod.yml up -d` (without the override) stops `rating-api`; remove the `/ratings` block and
reload Caddy. The old service and the `ratings` database were never touched.

## Inactive players

A player with no squad listing in the last 365 days is published with `active = false`: no rank, not in squads or
neighbours, hidden from `/players` unless `?inactive=true`, and he earns no dividend (dividend-service must read
`rating.player_rating.active`, or the API's `active` field, and pay only active players). The window is
`publish_pg.py --active-days 365`; inactive players listed within `--inactive-days 1095` are published at the as-of
date only.
