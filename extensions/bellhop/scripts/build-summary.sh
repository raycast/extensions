#!/bin/sh
set -eu
# Build a separately instrumented test executable. Raycast builds the distributed
# helper from BellhopPanel/Package.swift, independently of this script.
if [ "$(uname -s)" != Darwin ]; then
  echo "Skipping the macOS results panel on this platform"
  exit 0
fi
cd "$(dirname "$0")/.."
# Match the active Xcode compiler even inside a Nix shell with an older SDK.
unset SDKROOT CPATH C_INCLUDE_PATH CPLUS_INCLUDE_PATH OBJCPLUS_INCLUDE_PATH OBJC_INCLUDE_PATH LIBRARY_PATH
SDKROOT="$(/usr/bin/xcrun --sdk macosx --show-sdk-path)"
export SDKROOT
[ "$#" = 2 ] && [ "$1" = "--profile" ] || exit 64
output=$2
/usr/bin/xcrun --sdk macosx swiftc -sdk "$SDKROOT" -parse-as-library -Onone -profile-generate -profile-coverage-mapping -warnings-as-errors \
  -target "$(uname -m)-apple-macosx13.0" -swift-version 6 BellhopPanel/Sources/BellhopPanel/*.swift -o "$output"
