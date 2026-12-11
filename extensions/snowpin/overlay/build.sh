#!/bin/sh
# Builds the universal (Apple silicon + Intel) desktop overlay into assets/.
set -e
cd "$(dirname "$0")/.."
xcrun swiftc -O -target arm64-apple-macos12 overlay/SnowpinOverlay.swift -o /tmp/snowpin-overlay-arm64
xcrun swiftc -O -target x86_64-apple-macos12 overlay/SnowpinOverlay.swift -o /tmp/snowpin-overlay-x86_64
lipo -create /tmp/snowpin-overlay-arm64 /tmp/snowpin-overlay-x86_64 -output assets/snowpin-overlay
chmod +x assets/snowpin-overlay
rm -f /tmp/snowpin-overlay-arm64 /tmp/snowpin-overlay-x86_64
echo "built assets/snowpin-overlay"
