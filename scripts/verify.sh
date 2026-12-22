#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export NEXT_TELEMETRY_DISABLED=1
node scripts/check-starts.mjs
node scripts/check-evidence.mjs
# Use only a new loopback database with a random host port. No existing DB is reused.
db=$(docker run --rm -d --platform linux/amd64 -p 127.0.0.1::5432 \
  -e POSTGRES_USER=parkmate -e POSTGRES_PASSWORD=only_for_ci \
  -e POSTGRES_DB=parkmate_test postgis/postgis:17-3.5)
trap 'docker stop "$db" >/dev/null' EXIT
port=$(docker port "$db" 5432/tcp | cut -d: -f2)
export DATABASE_URL="postgresql://parkmate:only_for_ci@127.0.0.1:$port/parkmate_test"
export NODE_ENV=test PAYMENT_PROVIDER=stripe PLATFORM_FEE_BPS=500
unset DATABASE_CA_CERT STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET OBSERVE_APP_KEY OBSERVE_APP_SECRET
for attempt in {1..60}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U parkmate -d parkmate_test >/dev/null; then break; fi
  sleep 1
done
docker exec "$db" pg_isready -h 127.0.0.1 -U parkmate -d parkmate_test
(
 cd backend
 npm run db:migrate
 npm run db:migrate
 npm run lint
 npm test
 npm run build
 npm run test:e2e
 node test/host-payouts.mjs
 node test/cashfree.mjs
 PARKMATE_DISPOSABLE_PORT="$port" node ../scripts/check-two-drivers.mjs
)
(
 unset NODE_ENV DATABASE_URL
 cd frontend
 npm run lint
 npm test
 npm run build
)
