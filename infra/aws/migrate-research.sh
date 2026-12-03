#!/usr/bin/env bash
# Loads the research data (matches to the newest one in the research store, 2026-11-24 at the time
# of writing) into Postgres schema `research`, then publishes a rating snapshot into schema `rating`
# for rating-service. Safe to repeat: import-research skips rows already there, and each publish adds
# a snapshot (keeping the newest 3).
#
#   DATABASE_URL='postgresql://USER:PASS@HOST:5432/openelo?sslmode=require' infra/aws/migrate-research.sh
#
# Needs the research store built first (research/data/raw/openelo_research.sqlite3: `cd research && make warmup`,
# plus the recent Transfermarkt CSVs in research/data/raw/downloads/transfermarkt-recent/) and network access
# from this machine to the database (RDS security group: allow this machine's IP on 5432).
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL, e.g. postgresql://USER:PASS@HOST:5432/openelo?sslmode=require}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LOADER="$ROOT/services/ingestion-service/loader"
RESEARCH="$ROOT/research"

[ -f "$RESEARCH/data/raw/openelo_research.sqlite3" ] || { echo "research store missing: cd research && make warmup"; exit 1; }
[ -d "$LOADER/.venv" ] || { python3 -m venv "$LOADER/.venv" && "$LOADER/.venv/bin/pip" install -q -r "$LOADER/requirements.txt"; }
[ -d "$RESEARCH/.venv" ] || (cd "$RESEARCH" && make setup)
"$RESEARCH/.venv/bin/pip" install -q "psycopg[binary]>=3.1"

echo "== 1/2 research store -> schema research"
(cd "$LOADER" && .venv/bin/python -m apisports_loader import-research)
echo "== 2/2 rating snapshot -> schema rating"
(cd "$RESEARCH" && .venv/bin/python publish_pg.py)
echo "done: point rating-service at this database (DATABASE_URL_JDBC, DATABASE_USER, DATABASE_PASSWORD)"
