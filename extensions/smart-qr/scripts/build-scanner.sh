#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
for arch in arm64 x86_64; do
  xcrun swiftc -O -target "$arch-apple-macosx13.0" Scanner.swift -o "$tmp/$arch"
done
xcrun lipo -create "$tmp/arm64" "$tmp/x86_64" -output "$tmp/scanner"
for arch in arm64 x86_64; do xcrun lipo "$tmp/scanner" -verify_arch "$arch"; done
chmod 755 "$tmp/scanner"
mv "$tmp/scanner" assets/scanner
