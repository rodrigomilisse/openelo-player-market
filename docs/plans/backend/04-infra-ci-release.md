# 04. Infrastructure, CI and release

## 1. What exists (AWS account 317350860477, eu-north-1)

- S3 buckets: `openelo-player-market-site-v2-b5a937` (demo site), `-site-c1098c`, `-ui-c38160` (old), `openelo-deploy-658bb1`, `openelo-research-data-06adf1` (private data).
- CloudFront: three distributions (13). No functions, no WAF check possible with the current permissions.
- EC2 `t4g.small` `openelo-origin` (running, 14). IAM user `deployer`. No RDS, no ECR repositories listed.
- Stack definitions (untracked in the main checkout): `infra/aws/compose.prod.yml`, `Caddyfile`, `provision-ec2.sh`, `ec2-bootstrap.sh`, `deploy-on-host.sh`, `deploy-site.sh`, `initdb/10-ratings.sql`.

## 2. Sizing

`compose.prod.yml` memory limits: caddy 64 + rating-service 384 + market-service 640 + postgres 512 + redis 128 = **1,728 MB** on a 2 GB box
(about 1.9 GB usable). It already fits only without anything else. The model run, Keycloak (about 600 MB) and an always-on dividend-service do not.

| Option | Monthly (eu-north-1, approx.) | When |
|---|---|---|
| One `t4g.medium` (4 GB) running everything including Postgres, daily pg_dump to S3 | about $25 plus EBS | closed beta |
| `t4g.small` for services + RDS `db.t4g.micro` (PITR backups) | about $18 + $15 | when real users hold balances |
| Two boxes (app, data), RDS Multi-AZ, ECS Fargate | $100 or more | only when real money is in scope |

Recommendation: `t4g.medium` for P3 to P6, with auth via Cognito (decision 2) to avoid Keycloak's memory, the dividend job as a one-shot container, and the heavy
rating run **off the box** (spot `c7g.xlarge` for a few minutes, or the owner's machine as today).

## 3. Network and edge

- CloudFront terminates TLS; origin over HTTP with `X-Origin-Secret` (Caddy rule exists). For real money, use HTTPS to the origin or a VPC origin.
- Security group: port 80 only from the CloudFront managed prefix list (`com.amazonaws.global.cloudfront.origin_facing`); no SSH, use SSM Session Manager; IMDSv2 required.
- Behaviours: `/*` S3 (static), `/data/*` rating-service (cache 5 min, compress), `/api/*` market-service (no cache, forward `Authorization`, `Idempotency-Key`).
- Demo gate: viewer-request CloudFront Function with basic auth (15). Rate limiting: CloudFront WAF rate rule per IP on `/api/*`.
- Custom domain and ACM certificate (us-east-1) once `siteUrl` exists; update the sitemap guard (`--site-url` must be a real https origin).

## 4. Secrets and configuration

`.env` on the host (never committed) holds `DB_PASSWORD`, `ORIGIN_SECRET`. Move to SSM Parameter Store (SecureString, free) and read at deploy
(`deploy-on-host.sh` writes the file). Per-service DB users: `rating_rw` (loader), `rating_ro` (API), `market_app`, `dividend_job`; the read API must use the read-only role.
Spring `prod` profile: `ddl-auto=validate`, `include-stacktrace=never`, health only on actuator; remove `/dev/clock` in prod.

## 5. CI/CD (GitHub Actions, new `.github/workflows/`)

| Workflow | Trigger | Steps |
|---|---|---|
| `java.yml` | PR and push | `./mvnw -B verify` for market, rating, dividend (Testcontainers, JDK 21 or the repo's), cache `~/.m2` |
| `python.yml` | PR | `pytest` for `pipeline/` and the dividend reference; the exporter invariants on a small fixture DB |
| `site.yml` | PR touching `frontend/web/` | `node --test frontend/web/build/guard.test.mjs` (project rule) and `build.mjs` preview, `verify.mjs` |
| `hygiene.yml` | PR | block files over 5 MB, `research/data`, `*.pkl`, `*.sqlite3`, `.env*` (12) |
| `image.yml` | tag `v*` | build arm64 images with Buildx, push to ECR (create repos `openelo/market`, `/rating`, `/dividend`) |
| `deploy.yml` | manual (`workflow_dispatch`) with environment approval | assume an OIDC role (no long-lived keys), SSM Run Command running `deploy-on-host.sh <tag>`; smoke test; roll back on failure |

The site publishing path stays manual: `deploy.sh`/`build.mjs --production` are owner-only by project rule and keep the approval file and data gate.
Branch protection on `master`; no agent pushes straight to it. Replace the shared `deployer` user keys with an OIDC role and least-privilege policy.

## 6. Environments and release

1. **dev**: `infra/compose.yml` (Postgres 17 on 5432, Redis) plus the local `oe-dev-pg` container on 5441 used by the pipeline.
2. **staging**: same Compose file, second project name on the same box (`COMPOSE_PROJECT_NAME=staging`, different ports, separate DBs `ratings_stg`, `market_stg`), reached through a CloudFront test distribution with the demo gate.
3. **production**: Compose project `prod`.
Release: tag, build images, deploy to staging, run the smoke suite (health, `/data/meta.json`, sign-up, mint, redeem, order, dividend dry run), approve, deploy to production, watch 30 minutes. Flyway migrations are **forward-only and backward-compatible** for one release (expand, then contract), so an image rollback never meets a schema it cannot read.

## 7. Backups, monitoring, operations

- **Backups**: nightly `pg_dump -Fc` of each DB to a private bucket with lifecycle (30 daily, 12 monthly) and KMS encryption; EBS snapshots daily (DLM); weekly restore into staging with a row-count and ledger-invariant check; written in a runbook. Ledger data is the one thing that cannot be re-derived, so the dump runs **before** each deploy too.
- **Monitoring**: CloudWatch agent (logs, memory, disk), alarms on 5xx rate, p95 latency, disk over 80%, instance status; an external uptime check; a dead-man heartbeat from the daily job and the dividend job; ledger and dividend invariant checks as SQL run nightly that page on failure.
- **Logs**: structured JSON, request id, no balances or emails in logs; retention 30 days.
- **Budgets**: AWS Budget alert at $30 and $60 a month plus Cost Anomaly Detection (Cost Explorer shows near zero now because of credits).
- **Runbooks**: deploy, rollback, restore, stuck dividend day, Redis rebuild (ADR-0014), rotate secrets, take the market offline (CloudFront maintenance behaviour).

## 8. Security review items

Authn/z on all writes (02-G1), idempotency, input validation, per-user and per-IP rate limits, no direct DB access from the internet, dependency scanning (Dependabot, `mvn dependency-check`), image scanning (ECR), CORS limited to the site origin, CSP and security headers from `_headers`/CloudFront response policy, audit trail (`audit-service` later; for the beta, an append-only `audit_log` table with hash chain written by market-service), account takeover protections (MFA via the identity provider), abuse (multi-account farming of play-money grants).

## 9. Load and soak

- k6 scripts: read path (player pages, search) 300 rps from CloudFront and 50 rps direct; write path mix (60% quote, 20% mint, 10% order, 10% redeem) at 50 rps; soak 2 hours.
- Targets: p95 reads under 300 ms, writes under 500 ms, zero invariant violations, no memory growth over 2 hours.

## 10. Timeline sketch (one developer)

Week 1: P0 fixes, repo hygiene, CI skeleton, ECR. Week 2: P1 read path on staging, cutover. Weeks 3 to 5: auth, market API gaps, frontend wiring. Weeks 5 to 7: dividend job and settlement. Week 8: hardening, load test, restore drill. Weeks 9 to 10: closed beta. Real-money work is a separate project (legal first).
