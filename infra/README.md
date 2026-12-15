# infra

Local runtime stack: `compose.yml` starts PostgreSQL and Redis (what market-service needs; its migrations live with the service). Kafka, Keycloak, observability and CI configuration are not set up yet.

## AWS

`aws/migrate-research.sh` loads the research data (Postgres schema `research`) and a rating snapshot
(schema `rating`) into any Postgres, RDS included: `DATABASE_URL='postgresql://…?sslmode=require' infra/aws/migrate-research.sh`.
About 5 minutes; safe to repeat. Nothing here creates AWS resources.
