# infra

Local runtime stack (Docker Compose: PostgreSQL, Kafka, Keycloak, observability), database migrations and CI configuration. Not yet scaffolded.

## AWS

`aws/migrate-research.sh` loads the research data (Postgres schema `research`) and a rating snapshot
(schema `rating`) into any Postgres, RDS included: `DATABASE_URL='postgresql://…?sslmode=require' infra/aws/migrate-research.sh`.
About 5 minutes; safe to repeat. Nothing here creates AWS resources.
