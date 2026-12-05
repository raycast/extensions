#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$ROOT/assets"
clang -Wall -Wextra -Werror \
  -arch arm64 -arch x86_64 \
  "$ROOT/native/netfs-mount.c" \
  -framework NetFS -framework CoreFoundation \
  -o "$ROOT/assets/netfs-mount"
chmod 755 "$ROOT/assets/netfs-mount"
echo "Built universal NetFS helper at assets/netfs-mount"
