#!/bin/bash
# Builds assets/Keywrapped.app from counter.c and core.h, for Apple silicon and Intel.
# Run with:  npm run build-counter
set -euo pipefail
cd "$(dirname "$0")"
APP="../assets/Keywrapped.app"
BIN="$APP/Contents/MacOS/Keywrapped"

xcrun clang -O1 -Wall -o "${TMPDIR:-/tmp}/keywrapped-core-test" core_test.c
"${TMPDIR:-/tmp}/keywrapped-core-test" | tail -1

mkdir -p "$APP/Contents/MacOS"
cp Info.plist "$APP/Contents/Info.plist"
xcrun clang -O2 -Wall -arch arm64 -arch x86_64 -mmacosx-version-min=13.0 \
  -o "$BIN" counter.c -framework ApplicationServices -lsqlite3
codesign --force --sign - "$APP"
codesign --verify --strict "$APP"

# The counter must contain no networking calls at all.
if nm -u "$BIN" | grep -E '_(socket|connect|send|sendto|sendmsg|getaddrinfo|nw_|CFNetwork|CFSocket|CFStream|CFURL|xpc_)'; then
  echo "Refusing to build: networking symbols found above."
  rm -rf "$APP"
  exit 1
fi
echo "Libraries it uses:"
otool -L -arch arm64 "$BIN" | tail -n +2
shasum -a 256 "$BIN"
