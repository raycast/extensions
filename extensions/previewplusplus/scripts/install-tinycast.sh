#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TINYCAST_EXT_BASE="${HOME}/Library/Application Support/com.abueammar.tinycast/extensions"
DEST_DIR="${TINYCAST_EXT_BASE}/previewplusplus"

python3 "${ROOT_DIR}/scripts/build-tinycast.py"

mkdir -p "${DEST_DIR}/assets"
cp "${ROOT_DIR}/package.json" "${DEST_DIR}/package.json"
cp -R "${ROOT_DIR}/assets/." "${DEST_DIR}/assets/"
cp "${ROOT_DIR}/tinycast-dist/"*.js "${DEST_DIR}/"

echo "Installed Preview++ extension to Tinycast:"
echo "  ${DEST_DIR}"
echo "If Tinycast is already running, reload extensions or restart Tinycast to see the new commands."
