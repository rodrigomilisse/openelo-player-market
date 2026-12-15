# OpenElo Player Market

A trading platform for positions in professional footballers, priced by a public bonding curve and paying dividends pegged to an open, reproducible rating (OpenElo). Design: [docs/Spec.md](docs/Spec.md).

| Path | Contents |
|---|---|
| `docs/` | Spec, architecture decision records (`docs/adr/`) |
| `services/` | Backend microservices (see [ADR-0001](docs/adr/0001-service-decomposition.md)) |
| `infra/` | Docker Compose stack for local development (`infra/compose.yml`: Postgres and Redis), deploy files for the EC2 box (`infra/aws/`) |
| `frontend/` | The public site and market preview (`frontend/web/`) and the React app (`frontend/app/`); see [frontend/README.md](frontend/README.md) |
| `pipeline/` | Fetch, rate and export: writes the site's `data/*.json` |
| `research/` | Offline rating-validation tool (Python, never deployed) |

Deploying: [docs/deploy-site.md](docs/deploy-site.md), [docs/deploy-market.md](docs/deploy-market.md), [docs/deploy-rating-api.md](docs/deploy-rating-api.md).
