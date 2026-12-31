#!/bin/bash
# Open a Teleport database in DBeaver.
#
# Usage: connect-database-dbeaver.sh <connection> <username> <database> <driver>
#   <driver> is a DBeaver driver id, e.g. "postgresql:postgres-jdbc".
#
# Starts a local `tsh proxy db` tunnel, then hands DBeaver a temporary
# connection through its `-con` command-line option. When DBeaver is already
# running, the new launcher forwards the connection to the running instance.

CONNECTION="$1"
USERNAME="$2"
DATABASE="$3"
DRIVER="$4"

PORT=10000
for ((port=10000; port<=65535; port++)); do
  (echo >/dev/tcp/localhost/$port) &>/dev/null && continue || { PORT=$port; break; }
done

LOG="$(mktemp -t teleport-dbeaver)"
nohup tsh proxy db --port "${PORT}" --tunnel "${CONNECTION}" --db-user="${USERNAME}" --db-name="${DATABASE}" >"${LOG}" 2>&1 &
TSH_PID=$!
# If this script is stopped (Raycast's time limit), stop the tunnel with it.
trap 'kill "${TSH_PID}" 2>/dev/null; rm -f "${LOG}"; exit 1' TERM INT

# Wait until this tsh listens on the port, instead of sleeping blindly. Another
# tunnel may have taken the port since it was found free: checking that the
# listener is this tsh makes sure DBeaver never connects to another database.
# Stop and report tsh's error if it exits or never listens.
READY=0
for _ in $(seq 1 40); do
  if /usr/sbin/lsof -nP -iTCP:"${PORT}" -sTCP:LISTEN -t 2>/dev/null | grep -qx "${TSH_PID}"; then
    READY=1
    break
  fi
  kill -0 "${TSH_PID}" 2>/dev/null || break
  sleep 0.5
done
if [ "${READY}" != 1 ]; then
  kill "${TSH_PID}" 2>/dev/null
  cat "${LOG}" >&2
  rm -f "${LOG}"
  echo "The Teleport tunnel did not start." >&2
  exit 1
fi
rm -f "${LOG}"
trap - TERM INT

# DBeaver reuses an existing connection with the same name without updating its
# port, so the port is part of the name to always target the current tunnel.
SPEC="driver=${DRIVER}|host=127.0.0.1|port=${PORT}|user=${USERNAME}|name=${CONNECTION} (Teleport :${PORT})|connect=true|openConsole=true"
if [ -n "$DATABASE" ]; then
  SPEC="${SPEC}|database=${DATABASE}"
fi

# Nothing will use the tunnel if DBeaver does not open.
if ! open -n -b org.jkiss.dbeaver.core.product --args -nosplash -bringToFront -con "${SPEC}"; then
  kill "${TSH_PID}" 2>/dev/null
  echo "Could not open DBeaver." >&2
  exit 1
fi
