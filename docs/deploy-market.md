# Deploying market-service (play money) on the EC2 box

Same box and database server as rating-api (`docs/deploy-rating-api.md`). Play money only: ADR-0021 A1.8.

## What is public, and what is not

- `/api/*` on CloudFront goes to market-service (Caddy strips `/api`). The site's `marketApi` is `/api`.
- **Blocked at Caddy** (403): `/api/bank/*` (deposit and withdraw: no limits, no authentication), `/api/dev/*`
  (the manual clock, also off unless `openelo.clock.mode=manual`), `/api/actuator/*`.
- Starting credits are granted by the server at `POST users {owner:"play"}`: 1,000 credits, once per account.
- There is no authentication yet (ADR-0022): a play account is its id, kept in the browser. Anyone who knows an id
  can act as it, and anyone can open any number of accounts. Rate limiting is not in place.
- No redemption (ADR-0021): `POST curve/redeem` and the SELL quote answer 410.

## Start

```bash
cd services/market-service && ./mvnw -DskipTests package
cp target/market-service-*.jar market-service.jar      # next to Dockerfile.run, then ship both to the box
docker build -f Dockerfile.run -t openelo/market-service:local .
docker compose -f compose.prod.yml -f compose.rating-api.yml -f compose.market.yml --profile market --env-file .env up -d market-service redis
curl -s http://localhost:8080/market/config            # inside the network: {"creditUnit":...,"tick":...}
```

Memory on the 2 GB box: market-service `-Xmx256m` in a 420 MB container, Redis capped at 96 MB.

## Rollback

`docker compose ... stop market-service redis`, remove the `/api` blocks in Caddy, and the `api/*` CloudFront
behavior. The database `market` keeps the play accounts; drop it only if they are not wanted.
