# Backend roadmap and go-live checklist

Goal: move from "static JSON on S3 plus a play-money market simulated in the browser" to "ratings, market and dividends served by real
services over PostgreSQL", and be able to put it live in stages without ever settling money on an unvalidated number.

## 1. Where things are today (checked 2026-11-27)

| Piece | State | Evidence |
|---|---|---|
| Rating pipeline | Works offline: `load_research.py` (SQLite research store to Postgres) then `export.py` (models to JSON). Runs in hours; a precomputed series pickle speeds it. | `pipeline/`, `research/candidate.py` |
| Published data | JSON files in S3 `data/` (16,579 players, 370 clubs, 4.1 MB rankings). Also `export.py --db` writes the same documents to `published_docs` (main checkout only). | live site, `publish_dir.py` |
| `rating-service` | Only a read API: `GET /data/**` serves `published_docs`. No rating logic, no Flyway, health endpoint only. 3 Java files. | `services/rating-service` (main checkout) |
| `market-service` | Real code: double-entry ledger, wallets, bonding curve and heat (`pricing`), mint/redeem, P2P order book, deposits/withdrawals, Redis balance projection, Flyway V1 to V17, dev clock. **No authentication**, `quote` endpoint returns 501, one smoke test. | 78 Java files, `application.properties` |
| `dividend-service` | **README only.** Design is in ADR-0019 (Proposed). | `services/dividend-service/README.md` |
| `ingestion-service` | Java adapter for football-data.org (free tier, no line-ups). The real data path today is the Python `pipeline/` instead. | ADR-0017 |
| `gateway`, `audit-service`, Keycloak | README only / not started. | ADR-0001 |
| Frontend market | All simulated in `mock.js` + `api.js` (`FEES`, `POOL`, `book`, `quote`, `projection`, wallet in `localStorage`). | `FEATURES.md` |
| Hosting | S3 + CloudFront (3 distributions, 1 current). EC2 `t4g.small` with an unused stack. Stack files in `infra/aws/` are untracked. | AWS, main checkout |
| CI | None for services. `.github/` has only Copilot instructions. | `.github/` |

## 2. Target architecture (first go-live, play money)

```
 browser ──HTTPS──▶ CloudFront ──static──▶ S3 (site/)
                       │  ├─ /data/*  ─▶ rating-service ──▶ Postgres (ratings)      [01]
                       │  └─ /api/*   ─▶ market-service ──▶ Postgres (market) + Redis [02]
                       │                      ▲   │ settles dividend days
 daily job (cron/ECS) ─┴▶ rate+export ─▶ ratings DB ─▶ dividend job (03) ─▶ market-service
```
- One Postgres instance, separate databases (`ratings`, `market`; already in `infra/aws/initdb`).
- `dividend-service` runs as a **scheduled job**, not an always-on service, until load justifies it (memory, see 04).
- Kafka and the outbox relay are **deferred**: services talk through database tables and HTTP for v1 (ADR-0001 remains the target). Keep the outbox table so Kafka can be added.
- Play money first. No deposits of real money, no KYC, no payouts (Spec §4: regulatory classification comes first).

## 3. Phases

| Phase | Deliverable | Exit criteria | Doc | Effort |
|---|---|---|---|---|
| P0 | Demo fixes 01 to 15 | Checklists in `demo-fixes/` pass | `../demo-fixes/` | 2 to 3 days |
| P1 | Ratings served from Postgres through `rating-service`; CloudFront `data/*` points to it; JSON on S3 kept as fallback | Site works unchanged; p95 under 300 ms for `/data/players/<id>.json`; rollback tested | [01](01-postgres-read-path.md) | 3 to 5 days |
| P2 | Daily job: fetch/load, rate, snapshot (immutable), publish, verify | Runs unattended 7 days, alerts on failure; each day's `snapshot_id` is stored | 01 section 5 | 3 days |
| P3 | Accounts and market API: auth, share-player mapping, quotes, order book reads, positions; `api.js` talks to the API behind a flag | Two testers trade for a week; ledger invariants hold; no browser-side balance | [02](02-market-service.md) | 2 to 3 weeks |
| P4 | Dividend day: pool, weights, index, settlement, projection endpoints | Three consecutive days settle with Σ payout ≤ pool and a golden test passes | [03](03-dividend-service.md) | 2 to 3 weeks |
| P5 | Hardening: backups, monitoring, CI/CD, load test, security review | Restore drill done; CI green; runbook written | [04](04-infra-ci-release.md) | 1 to 2 weeks |
| P6 | Closed beta (invited play-money users) | Two weeks without a ledger incident | 04 | 2 weeks |
| Later | Real money: legal opinion, KYC, payments, licensing, Kafka, audit-service, gateway | Out of scope here | Spec §4 | n/a |

P1 and P2 can start immediately after P0 and need no new services. P3 and P4 overlap: the dividend job needs holdings from the
market ledger, but can be built and tested against fixtures first.

## 4. Decisions the owner has to make (blocking)

1. **Data licence** (ADR-0017 open point 1): ratings are computed from scraped Transfermarkt-derived data. Publishing is gated; going live needs a licensed provider or a legal position. Blocks any public launch beyond a private demo.
2. **Identity**: Keycloak (ADR-0001) or a managed provider such as Cognito for the pilot. Keycloak needs about 600 MB RAM and operations.
3. **Stake split A/B/C** (ADR-0019): decides whether redemption and per-player credit reserves exist. P3 and P4 depend on it.
4. **Dividend constants**: `S` (400 to 500) and drain rate (mock uses 0.35% a day, about 10% a month).
5. **Real-money intent and jurisdiction**: play money first is assumed here.
6. **Hosting shape**: bigger EC2 (about $25 a month) or RDS plus small compute (about $45 a month).
7. **Share term** (3 years in the frontend, placeholder): per-lot term and maturity rule.

## 5. Go-live checklist (first public play-money launch)

Technical
- [ ] All services built and tested in CI from a pushed branch (11).
- [ ] `ratings` and `market` databases created by Flyway migrations, not by hand.
- [ ] Authentication on every write endpoint; `userId` comes from the token, not the body.
- [ ] Idempotency keys on mint, redeem, order, cancel, deposit (ADR-0004).
- [ ] Ledger invariants checked nightly: Σ postings per transaction is 0, no negative available balance, Redis equals Postgres.
- [ ] Dividend invariants checked per day (03).
- [ ] Backups: nightly `pg_dump` to the private bucket, EBS snapshots, a restore drill logged.
- [ ] Monitoring: health checks, error-rate and latency alarms, daily job heartbeat.
- [ ] Rate limits at CloudFront or the gateway; WAF rule for bursts.
- [ ] Secrets in SSM Parameter Store or Secrets Manager, none in git or in images.
- [ ] Load test: 200 concurrent users, mint/redeem/order mix, 10 minutes.
- [ ] Security review (`/security-review`) on market-service and auth.

Content and legal
- [ ] Data licence settled (decision 1); `.publish-approved` created by the owner.
- [ ] Privacy and Terms reviewed by a lawyer, "Draft" label removed, company details filled.
- [ ] Every price shows "simulated play money, not a real transfer fee" (Spec §3).
- [ ] Waitlist data processor named in Privacy (demo-fixes/05).

## 6. Rollback

Every cutover keeps the previous path alive: the S3 `data/` folder stays until P1 has run for 14 days; the browser-side market stays behind
`CONFIG.marketMode = 'local'` until P3 is proven; CloudFront behaviours can be switched back in minutes (`aws cloudfront update-distribution`). A
ledger incident means: set the API behaviour to a static maintenance page, snapshot the DB, investigate, restore from the nightly dump if needed.
