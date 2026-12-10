#!/bin/sh
set -eu

extension_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
extensions_dir=${1:-"$HOME/Library/Application Support/Floe/Extensions"}
destination="$extensions_dir/wyrmrss"

if ! command -v bun >/dev/null 2>&1; then
  printf '%s\n' "Bun is required. Install Bun, then rerun this script." >&2
  exit 1
fi

staging=$(mktemp -d "${TMPDIR:-/tmp}/wyrmrss-floe.XXXXXX")
trap 'rm -rf -- "$staging"' EXIT
cd "$extension_root"
cp package.json package-lock.json "$staging/"
cp -R src assets "$staging/"
(cd "$staging" && bun install --ignore-scripts)

mkdir -p "$destination"
rsync -a --exclude bun.lock --exclude bun.lockb "$staging/" "$destination/"
printf 'Installed WyrmRSS in %s\n' "$destination"
printf '%s\n' 'Open Floe Settings → Commands → WyrmRSS to enter your Fever credentials, then launch Browse Articles.'
