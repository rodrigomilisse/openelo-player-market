# OpenElo Player Market

A trading platform for positions in professional footballers, priced by a public bonding curve and paying dividends pegged to an open, reproducible rating (OpenElo). Design: [docs/Spec.md](docs/Spec.md).

| Path | Contents |
|---|---|
| `docs/` | Spec, architecture decision records (`docs/adr/`) |
| `services/` | Backend microservices (see [ADR-0001](docs/adr/0001-service-decomposition.md)). Built: `market-service` (ledger, trading, accounts, launch list), `rating-service` (the public read API), `ingestion-service`. `audit-service`, `dividend-service` and `gateway` are design notes so far |
| `pipeline/` | Fetch matches, rate, and export the site's data (Python) |
| `infra/` | Docker Compose for local Postgres and Redis, AWS deploy scripts |
| `frontend/` | The public site and play-money market preview (`web/`) and the React app (`app/`) |
| `research/` | Offline rating-validation tool (Python, never deployed) |
