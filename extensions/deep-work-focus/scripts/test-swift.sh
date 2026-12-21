#!/usr/bin/env bash
set -euo pipefail

# SwiftPM's generated runner needs the same framework search path as the
# test target on Command Line Tools installations without full Xcode.
frameworks="$(xcode-select -p)/Library/Developer/Frameworks"
set -- --package-path swift --enable-swift-testing
if [[ -d "$frameworks/Testing.framework" ]]; then
  set -- "$@" -Xswiftc -F -Xswiftc "$frameworks"
fi
log="$(mktemp)"
trap 'rm -f "$log"' EXIT
swift test "$@" 2>&1 | tee "$log"
if ! grep -Eq 'Test run with [1-9][0-9]* tests? .*passed' "$log"; then
  echo "Swift Testing did not report a successful, nonempty test run." >&2
  exit 1
fi
