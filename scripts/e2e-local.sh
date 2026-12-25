#!/usr/bin/env bash
# End-to-end run against the local build: builds the frontend, serves the bundle, starts the
# backend on a freshly seeded disposable database and runs Playwright in each viewport project.
#
# Usage: bash scripts/e2e-local.sh [--core|--full] [--grep <pattern>] [--project <name>]
#   --full (default)  every spec        --core  only tests tagged @core
#   --grep <pattern>  narrow either mode to titles matching the pattern
#   --project <name>  run one of desktop-1080 and phone-390 (default: both)
# Needs: MongoDB reachable and running as a replica set (E2E_MONGO_URL, default
#        mongodb://127.0.0.1:27018/, local host only, ending in "/"), E2E_PASSWORD (password of
#        every seeded account).
# Optional: E2E_OUT_DIR (logs, mail outbox and Playwright output);
#           UI_BASELINE_MODE=generate|update (see tests/utils/ui-baseline.js;
#           update needs a run without --grep, because it prunes what the run did not exercise);
#           UI_AUDIT_SPACING=off skips the spacing audit, for platforms other than Windows such
#           as a Linux CI runner (the spacing baseline was measured with Windows fonts; axe,
#           console and request checks still run).
# The backend always runs with scripts/e2e/offline-guard.mjs and scripts/e2e/mail-outbox.mjs
# preloaded. Every backend value is passed through the environment, which the backend's dotenv
# never overrides; the script itself reads and writes no .env file. The specs always log in as
# the seeded accounts.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODE=full
GREP=""
PROJECTS=(desktop-1080 phone-390)
while [ $# -gt 0 ]; do
  case "$1" in
    --core) MODE=core ;;
    --full) MODE=full ;;
    --grep) GREP="${2:?--grep needs a pattern}"; shift ;;
    --project)
      case "${2:-}" in
        desktop-1080|phone-390) PROJECTS=("$2"); shift ;;
        *) echo "--project needs desktop-1080 or phone-390" >&2; exit 2 ;;
      esac ;;
    *) echo "unknown option: $1 (usage: e2e-local.sh [--core|--full] [--grep <pattern>] [--project <name>])" >&2; exit 2 ;;
  esac
  shift
done

if [ "${UI_BASELINE_MODE:-check}" = update ] && [ -n "$GREP" ]; then
  echo "UI_BASELINE_MODE=update needs a run without --grep: entries of the specs it skips would be dropped." >&2
  exit 2
fi

: "${E2E_PASSWORD:?E2E_PASSWORD must be set (password of every seeded account)}"
MONGO_URL="${E2E_MONGO_URL:-mongodb://127.0.0.1:27018/}"
OUT="${E2E_OUT_DIR:-$ROOT/test-results/e2e-local}"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
if command -v cygpath >/dev/null 2>&1; then OUT="$(cygpath -m "$OUT")"; fi

# Reachability probe of the MongoDB host and port from the URL; only the host is ever printed.
HOSTPORT="$(printf '%s' "$MONGO_URL" | sed -E 's#^mongodb://([^@/]*@)?([^/?,]+).*#\2#')"
MONGO_HOST="${HOSTPORT%%:*}"
MONGO_PORT="${HOSTPORT##*:}"
[ "$MONGO_PORT" = "$HOSTPORT" ] && MONGO_PORT=27017
if ! (exec 3<>"/dev/tcp/$MONGO_HOST/$MONGO_PORT") 2>/dev/null; then
  echo "MongoDB is not reachable on host $MONGO_HOST port $MONGO_PORT. Start it, or set E2E_MONGO_URL." >&2
  exit 1
fi

# Audited writes run in transactions, which only a replica set allows. The URL is read from the
# environment so that it never shows in the process list.
# Only the error's name is printed: its message may quote the URL. Ten seconds covers the election
# after a restart.
if ! REASON="$(cd "$ROOT/backend" && PROBE_URL="$MONGO_URL" node -e '
  const fail = (error) => {
    if (error) process.stdout.write(error.name);
    process.exit(1);
  };
  require("mongoose")
    .connect(process.env.PROBE_URL, { serverSelectionTimeoutMS: 10000 })
    .then((m) => m.connection.db.admin().command({ hello: 1 }))
    .then((hello) => (hello.setName ? process.exit(0) : fail()), fail);
')"; then
  echo "MongoDB on port $MONGO_PORT is not a replica-set member, or could not be reached as one${REASON:+ ($REASON)}: start mongod with --replSet rs0, then run once in mongosh: rs.initiate({_id:\"rs0\",members:[{_id:0,host:\"127.0.0.1:$MONGO_PORT\"}]})" >&2
  exit 1
fi

# Never stop or reuse a stack someone else runs: the ports must be free.
for port in 5173 8080; do
  if curl -s -o /dev/null --max-time 2 "http://localhost:$port/"; then
    echo "port $port is in use; stop that stack first (the runner owns 5173 and 8080)." >&2
    exit 1
  fi
done

if [ "${UI_BASELINE_MODE:-check}" = generate ] && [ "$(tr -d '[:space:]' <"$ROOT/tests/ui-baseline.json")" != "{}" ]; then
  echo "UI_BASELINE_MODE=generate needs an empty tests/ui-baseline.json; use UI_BASELINE_MODE=update to shrink it." >&2
  exit 1
fi

# kill alone ends only the MSYS process on Windows and leaves its node.exe children running,
# so there the whole tree is killed through the Windows pid.
stop_tree() {
  local winpid
  if command -v taskkill >/dev/null 2>&1 && winpid="$(cat "/proc/$1/winpid" 2>/dev/null)"; then
    taskkill //F //T //PID "$winpid" >/dev/null 2>&1 || true
  else
    kill "$1" 2>/dev/null || true
  fi
}

PIDS=()
cleanup() {
  trap - EXIT INT TERM
  for pid in "${PIDS[@]:-}"; do
    [ -n "$pid" ] && stop_tree "$pid"
  done
  for pid in "${PIDS[@]:-}"; do
    [ -n "$pid" ] && wait "$pid" 2>/dev/null || true
  done
}
trap cleanup EXIT
trap 'exit 130' INT TERM

wait_for() { # <url> <pid> <name>: bounded wait for any HTTP answer
  for _ in $(seq 1 120); do
    curl -s -o /dev/null --max-time 2 "$1" && return 0
    kill -0 "$2" 2>/dev/null || { echo "$3 exited early; see $OUT/$3.log" >&2; return 1; }
    sleep 0.5
  done
  echo "$3 did not answer on $1 within 60 s; see $OUT/$3.log" >&2
  return 1
}

file_url() { # preload path as a file URL; Windows paths need the drive form
  if command -v cygpath >/dev/null 2>&1; then echo "file:///$(cygpath -m "$1")"; else echo "file://$1"; fi
}

BACKEND_ENV=(
  "CONNECTION_STRING=$MONGO_URL" NODE_ENV=e2e FRONTEND_URL=http://localhost:5173 PORT=8080
  JWT_SECRET=e2e-only-secret-not-for-real-use-0123456789 STRICT_CONFIG=1 STRIPE_SECRET_KEY=sk_test_dummy STRIPE_WEBHOOK_SECRET=whsec_dummy
  EMAIL_USER=e2e@example.test EMAIL_PASS=dummy RATE_LIMIT_FACTOR=100 "E2E_OUT_DIR=$OUT"
  # A past day, so there is a daily puzzle whatever day the run is on.
  DAILY_EPOCH=2026-01-01
  "NODE_OPTIONS=--import=$(file_url "$ROOT/scripts/e2e/offline-guard.mjs") --import=$(file_url "$ROOT/scripts/e2e/mail-outbox.mjs")"
)

echo "== build frontend"
(cd "$ROOT/frontend" && VITE_API_URL=http://localhost:8080 node node_modules/vite/bin/vite.js build) >"$OUT/build.log" 2>&1 \
  || { tail -20 "$OUT/build.log" >&2; exit 1; }

echo "== seed database e2e"
# the seed script exits 0 without a line when it did not run, so its report is checked
SEED_OUT="$(cd "$ROOT/backend" && env "${BACKEND_ENV[@]}" node scripts/seed-e2e.js 2>&1)" \
  || { echo "$SEED_OUT" >&2; exit 1; }
echo "$SEED_OUT"
echo "$SEED_OUT" | grep -q '^seeded ' || { echo "the seed did not report 'seeded '; nothing was seeded." >&2; exit 1; }

echo "== start backend :8080 and preview :5173"
(cd "$ROOT/backend" && exec env "${BACKEND_ENV[@]}" node index.js) >"$OUT/backend.log" 2>&1 &
PIDS+=("$!")
(cd "$ROOT/frontend" && exec node node_modules/vite/bin/vite.js preview --port 5173 --strictPort) >"$OUT/frontend.log" 2>&1 &
PIDS+=("$!")
wait_for http://localhost:8080/ "${PIDS[0]}" backend
wait_for http://localhost:5173/ "${PIDS[1]}" frontend

# The specs always log in as the seeded accounts, whatever the shell or a .env file holds.
export USER1=qaplayer1 USER2=qaplayer2 USER3=qaplayer3 ADMIN_USER=qaadmin1
export PASSWORD1="$E2E_PASSWORD" PASSWORD2="$E2E_PASSWORD" PASSWORD3="$E2E_PASSWORD" ADMIN_PASSWORD="$E2E_PASSWORD"
export UI_SEEN_FILE="$OUT/ui-seen.jsonl"
rm -f "$UI_SEEN_FILE"

# --core and --grep both narrow the run; Playwright takes one pattern, so require both with lookaheads.
PATTERN="$GREP"
if [ "$MODE" = core ]; then PATTERN="(?=.*@core)${GREP:+(?=.*$GREP)}"; fi
ARGS=()
[ -n "$PATTERN" ] && ARGS+=(--grep "$PATTERN")

STATUS=0
cd "$ROOT"
for project in "${PROJECTS[@]}"; do
  echo "== playwright $project"
  START=$SECONDS
  # In the background and waited for, so a signal reaches the trap at once and cleanup can stop it.
  node node_modules/@playwright/test/cli.js test --project "$project" --output "$OUT/playwright-$project" "${ARGS[@]}" \
    > >(tee "$OUT/playwright-$project.log") 2>&1 &
  PIDS+=("$!")
  wait "$!" && RESULT=pass || { RESULT=FAIL; STATUS=1; }
  PIDS=("${PIDS[@]:0:2}")
  echo "== $project $RESULT in $((SECONDS - START)) s"
done
exit "$STATUS"
