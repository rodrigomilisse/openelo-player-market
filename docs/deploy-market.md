# Deploying market-service (play money) on the EC2 box

Same box and database server as rating-api (`docs/deploy-rating-api.md`). Play money only: ADR-0021 A1.8.

## What is public, and what is not

- `/api/*` on CloudFront goes to market-service (Caddy strips `/api`). The site's `marketApi` is `/api`.
- **Blocked at Caddy** (403): `/api/bank/*` (deposit and withdraw: no limits, no authentication; also switched off in
  the service itself by `OPENELO_BANK_ENABLED=false` in `compose.market.yml`, so they answer 404 even if Caddy
  changes), `/api/dev/*` (the manual clock, also off unless `openelo.clock.mode=manual`), `/api/actuator/*`.
- Starting credits are granted by the server at `POST users {owner:"play"}`: 1,000 credits, once per account.
- Sign-in is optional (ADR-0022, phase 1 built into this service for the beta): `/auth/signup`, `/auth/login`,
  `/auth/session`, `/auth/logout`, email and password, BCrypt hashes, a 30-day `HttpOnly` `openelo_session` cookie.
  An account with a sign-in only accepts writes carrying its own cookie (`AuthFilter`). A play account without one is
  still just its id, so anyone who knows that id can act as it, and anyone can open any number of accounts. No password
  reset or email check yet, no rate limiting beyond 10 failed logins per email (15 minutes lockout, in memory).
- Dividends: hourly job pays the UTC day once (`dividend_runs`). It reads ratings from `OPENELO_RATINGS_URL`
  (default `http://rating-api:8082`); if that is down the day waits and retries. The pool is the `dividend-pool`
  platform account (`platform_accounts`), which every mint and trade fee goes to.
- No redemption (ADR-0021): `POST curve/redeem` and the SELL quote answer 410.
- Waitlist (`POST /waitlist`) is public; the admin list (`GET /admin/users`, `/admin/waitlist`) answers 404 unless
  `OPENELO_ADMIN_TOKEN` is set, and then only to requests carrying it in `X-Admin-Token`.
- Email (sign-up and waitlist confirmations) is off unless `OPENELO_SMTP_HOST` and `OPENELO_MAIL_FROM` are set
  (with `OPENELO_SMTP_USER` and `OPENELO_SMTP_PASSWORD`; port 587 and a daily cap of 300 by default).
  `compose.market.yml` doesn't pass these through: add them to the `market-service` environment on the box
  (from `.env`, never committed) to turn mail or the admin list on. Every setting:
  `services/market-service/README.md`.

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
