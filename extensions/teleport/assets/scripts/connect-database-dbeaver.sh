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

nohup tsh proxy db --port "${PORT}" --tunnel "${CONNECTION}" --db-user="${USERNAME}" --db-name="${DATABASE}" >/dev/null 2>&1 &

# Wait for the tunnel to accept connections instead of sleeping blindly.
for _ in $(seq 1 20); do
  (echo >/dev/tcp/localhost/$PORT) &>/dev/null && break
  sleep 0.5
done

# DBeaver reuses an existing connection with the same name without updating its
# port, so the port is part of the name to always target the current tunnel.
SPEC="driver=${DRIVER}|host=127.0.0.1|port=${PORT}|user=${USERNAME}|name=${CONNECTION} (Teleport :${PORT})|connect=true|openConsole=true"
if [ -n "$DATABASE" ]; then
  SPEC="${SPEC}|database=${DATABASE}"
fi

open -n -b org.jkiss.dbeaver.core.product --args -nosplash -bringToFront -con "${SPEC}"
