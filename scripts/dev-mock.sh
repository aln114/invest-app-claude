#!/usr/bin/env bash
# Everything on replayed ticks. REPLAY_SPEED=1|10|100  REPLAY_SCENARIO=normal|reconnect|gaps|stale
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f .env ]] && set -a && . ./.env && set +a
export MARKET_PROVIDER=mock
export OTP_SENDER="${OTP_SENDER:-dev}"
export CORS_ORIGINS="${CORS_ORIGINS:-http://localhost:8081,http://localhost:19006}"   # Expo web dev origins only   # explicit dev sender for local mock runs only
bash scripts/services-up.sh
node scripts/migrate.mjs
pnpm -s build
pids=()
for svc in api gateway workers; do
  if [[ -f services/$svc/dist/main.js ]]; then node services/$svc/dist/main.js & pids+=($!); fi
done
trap 'kill ${pids[*]} 2>/dev/null' EXIT INT TERM
echo "dev:mock running (speed ${REPLAY_SPEED:-1}x, scenario ${REPLAY_SCENARIO:-normal}). gateway ws://localhost:${GATEWAY_PORT:-3001}"
wait
