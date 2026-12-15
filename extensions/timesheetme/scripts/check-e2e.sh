#!/usr/bin/env bash
# Runs scripts/check-client.ts against a REAL, isolated TimesheetMe backend (backend/e2e/harness.py): temporary
# profile seeded with the e2e data (2 customers, 3 projects, analysed captures), never your own data.
# Ports 3301 / 8301, so the dev app can keep running. Needs the backend venv and the model (start the app once).
#   extensions/raycast/scripts/check-e2e.sh          E2E_KEEP=1 keeps the temporary folder
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
BACKEND="$REPO/backend"
PY="$BACKEND/.venv/bin/python"
PORT=3301; LLM_PORT=8301
TOKEN="check-raycast-app-token-0123"
ITOKEN="check-raycast-integration-token-0123"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/tsm-raycast-check.XXXXXX")"
UD="$WORK/user-data"
log() { echo "[check] $*"; }

PID=""
cleanup() {
  [ -n "$PID" ] && kill -TERM -- "-$PID" 2>/dev/null || true
  sleep 2
  [ -n "$PID" ] && kill -KILL -- "-$PID" 2>/dev/null || true
  if [ "${E2E_KEEP:-0}" = 1 ]; then log "kept: $WORK"; else rm -rf "$WORK"; fi
}
trap cleanup EXIT

( cd "$BACKEND" && "$PY" - "$UD" <<'PYEOF'
import sys
from pathlib import Path
sys.path.insert(0, "e2e")
from conftest import make_profile, real_user_data, MODEL
make_profile(Path(sys.argv[1]), real_user_data() / "model" / MODEL)
PYEOF
)

log "starting the isolated backend on $PORT"
cd "$BACKEND"
set -m   # own process group, killed as a whole by cleanup
TSM_API_TOKEN="$TOKEN" TSM_INTEGRATION_TOKEN="$ITOKEN" PYTHONUNBUFFERED=1 "$PY" e2e/harness.py \
  --resources-path "$REPO/resources" --user-data-path "$UD" --port $PORT --llm-port $LLM_PORT \
  --interval-screenshot 5 --interval-timesheet 600 > "$WORK/backend.log" 2>&1 &
PID=$!
set +m
for i in $(seq 1 150); do
  curl -sf -H "X-Api-Token: $TOKEN" "http://127.0.0.1:$PORT/e2e/state" 2>/dev/null | grep -q '"ready":true' && break; sleep 2
done
for i in $(seq 1 150); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$LLM_PORT/v1/models" || true)
  [ "$code" = 200 ] || [ "$code" = 401 ] && break; sleep 2
done

log "seeding (simulated captures through the real pipeline)"
"$PY" e2e/seed.py "http://127.0.0.1:$PORT" "$TOKEN" "$WORK"

log "turning local automation on and writing the connection file (what the app does)"
curl -sf -X PUT -H "X-Api-Token: $TOKEN" -H "Content-Type: application/json" -d '{"enabled": true}' \
  "http://127.0.0.1:$PORT/api/local-integration" > /dev/null
CONN="$WORK/local-api.json"
printf '{"version":1,"port":%s,"token":"%s","pid":%s,"appVersion":"check","startedAt":"%s","build":"direct"}\n' \
  "$PORT" "$ITOKEN" "$$" "$(date -u +%FT%TZ)" > "$CONN"
chmod 600 "$CONN"

log "client checks"
cd "$HERE"
TSM_CONNECTION_FILE="$CONN" TSM_APP_TOKEN="$TOKEN" npx tsx scripts/check-client.ts
