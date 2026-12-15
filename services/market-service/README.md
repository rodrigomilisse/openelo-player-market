# market-service

The money core: ledger, wallets, bonding-curve pricing and trading (minting new shares on the curve, and the P2P order book; there is no redemption, ADR-0021), play-money accounts with optional email sign-in, and daily dividends. One PostgreSQL database, one transaction boundary. Never split across services. See [ADR-0001](../../docs/adr/0001-service-decomposition.md).

## Run and test

The service and its integration tests need Postgres on `localhost:5432` (database, user and password `market`) and Redis on `localhost:6379`:

```bash
docker compose -f ../../infra/compose.yml up -d
./mvnw test
./mvnw spring-boot:run
```

Without them every `@SpringBootTest` fails with `Connection to localhost:5432 refused`.

## Settings

| Property (environment variable) | Default | What it does |
|---|---|---|
| `openelo.clock.mode` (`OPENELO_CLOCK_MODE`) | `system` | `manual`: a dev clock that only moves on command (`scripts/api.py time`); dividends follow it too |
| `openelo.bank.enabled` (`OPENELO_BANK_ENABLED`) | `true` | `POST bank/deposit` and `bank/withdraw`, for development and tests only: no limits, no sign-in check. Off on the deployed box |
| `openelo.cors.allowed-origins` (`OPENELO_CORS_ORIGINS`) | `http://localhost:8000` | Browser origins allowed to call the API |
| `openelo.ratings.url` (`OPENELO_RATINGS_URL`) | `http://rating-api:8082` | rating-service, read for the daily dividend weights |
| `openelo.admin-token` (`OPENELO_ADMIN_TOKEN`) | empty (off) | Token for `GET admin/users` and `admin/waitlist` (header `X-Admin-Token`) |
| `OPENELO_SMTP_HOST`, `_PORT`, `_USER`, `_PASSWORD`, `OPENELO_MAIL_FROM` | empty (off) | Sign-up and waitlist emails; no mail is sent unless host and from address are set |

Deploying: [docs/deploy-market.md](../../docs/deploy-market.md).
