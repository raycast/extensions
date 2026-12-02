#!/bin/sh
# Swap a demo Atuin history in for store screenshots, and back.
#
#   scripts/screenshot-mode.sh on    # ~/.atuin -> ~/.atuin.real, ~/.atuin-demo -> ~/.atuin
#   scripts/screenshot-mode.sh off   # puts the real history back
#   scripts/screenshot-mode.sh status
#
# Build the demo first: node scripts/demo-history.mjs ~/.atuin-demo
# While it is on, commands you run in a terminal go into the demo history.
set -eu

REAL="$HOME/.atuin"
SAVED="$HOME/.atuin.real"
DEMO="$HOME/.atuin-demo"

case "${1:-status}" in
  on)
    [ -d "$SAVED" ] && { echo "Already on: your history is in $SAVED"; exit 1; }
    [ -d "$DEMO/data" ] || { echo "No demo at $DEMO; run: node scripts/demo-history.mjs $DEMO"; exit 1; }
    [ -d "$REAL" ] || { echo "No Atuin folder at $REAL"; exit 1; }
    mv "$REAL" "$SAVED"
    mv "$DEMO" "$REAL"
    echo "Demo history is on. Your history is safe in $SAVED. Run '$0 off' when done."
    ;;
  off)
    [ -d "$SAVED" ] || { echo "Not on: $SAVED does not exist, nothing to restore"; exit 1; }
    [ -e "$DEMO" ] && { echo "$DEMO exists; move it away first so the demo is not overwritten"; exit 1; }
    mv "$REAL" "$DEMO"
    mv "$SAVED" "$REAL"
    echo "Your history is back in $REAL. The demo is kept in $DEMO."
    ;;
  status)
    if [ -d "$SAVED" ]; then echo "on: demo in $REAL, yours in $SAVED"; else echo "off: your history is in $REAL"; fi
    ;;
  *)
    echo "usage: $0 on|off|status"; exit 1
    ;;
esac
