#!/usr/bin/env bash
# Starts Postgres + Redis for dev/gate. Prefers docker compose (TimescaleDB image); falls back to
# native PG16 + Redis 7 when Docker Hub is unreachable (D-005).
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${USE_NATIVE:-}" != "1" ]] && docker compose version >/dev/null 2>&1 && docker info >/dev/null 2>&1 \
   && docker compose pull db redis >/dev/null 2>&1; then
  docker compose up -d db redis
  echo "services: docker compose (timescaledb + redis)"
  exit 0
fi
echo "services: native fallback (PostgreSQL 16 without TimescaleDB, Redis 7)"
if ! redis-cli ping >/dev/null 2>&1; then redis-server --daemonize yes --save '' --appendonly no >/dev/null; fi
if ! pg_isready -q -h localhost -p 5432; then
  pg_ctlcluster 16 main start
  for _ in $(seq 1 30); do pg_isready -q -h localhost -p 5432 && break; sleep 0.5; done
fi
su postgres -c "psql -qtAc \"SELECT 1 FROM pg_roles WHERE rolname='app'\"" | grep -q 1 \
  || su postgres -c "psql -qc \"CREATE ROLE app LOGIN PASSWORD 'app'\""
for db in app app_test; do
  su postgres -c "psql -qtAc \"SELECT 1 FROM pg_database WHERE datname='$db'\"" | grep -q 1 \
    || su postgres -c "createdb -O app $db"
done
redis-cli ping
pg_isready -h localhost -p 5432
