#!/bin/sh
# Submit the public Store PR only after local validation passes.
set -eu
cd "$(dirname "$0")/.."
npm install --no-audit --no-fund
npm run lint
npm run build -- -o dist
cmp assets/scanner dist/assets/scanner
node --test test/scan.test.cjs
if command -v qrencode >/dev/null && command -v magick >/dev/null; then
  node --test test/colors.test.cjs
fi
npm run publish
