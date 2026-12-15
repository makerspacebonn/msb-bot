#!/usr/bin/env bash
# test-db.sh: run the database tests (tests/db/) against a throwaway Postgres.
#   scripts/test-db.sh                 start the test DB, migrate, run all DB tests, remove the DB
#   scripts/test-db.sh <bun test args> pass a file or -t filter through
#   KEEP_TEST_DB=1 scripts/test-db.sh  leave the DB running afterwards (for poking at it)
# One run at a time: the DB has a fixed name and port (scripts/one-at-a-time.sh).
set -o errexit -o nounset -o pipefail
cd "$(dirname "$0")/.."

source scripts/one-at-a-time.sh
COMPOSE=(docker compose -p msb-bot-test -f docker-compose.test.yml)
export DATABASE_URL="postgres://msb_bot_test:msb_bot_test@127.0.0.1:55433/msb_bot_test"
export TEST_DATABASE_URL="$DATABASE_URL"
export TEST_MQTT_URL="mqtt://127.0.0.1:51883"

cleanup() {
  if [[ -z ${KEEP_TEST_DB-} ]]; then "${COMPOSE[@]}" down --volumes >/dev/null 2>&1 || true; fi
  one_at_a_time_release
}

one_at_a_time msb-bot-test-db
trap cleanup EXIT

step() { echo "── $1 ($((SECONDS - t0))s)"; }
t0=$SECONDS
step "starting test database and MQTT broker"
"${COMPOSE[@]}" down --volumes >/dev/null 2>&1 || true
"${COMPOSE[@]}" up -d --wait >/dev/null 2>&1
step "applying migrations"
bun run db:migrate >/dev/null
step "running database tests"
if (($# > 0)); then bun test "$@"; else bun test ./tests/db/; fi
step "done"
