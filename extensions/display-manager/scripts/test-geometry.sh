#!/bin/sh
set -eu
build_dir=$(mktemp -d "${TMPDIR:-/tmp}/display-manager-tests.XXXXXX")
trap 'rm -rf "$build_dir"' EXIT HUP INT TERM
swiftc swift/Sources/DisplayManager/Geometry.swift swift/Sources/DisplayManager/WindowPlacement.swift tests/main.swift -o "$build_dir/tests"
"$build_dir/tests"
swiftc -swift-version 6 -parse-as-library swift/Sources/DisplayManager/Geometry.swift swift/Sources/DisplayManager/WindowPlacement.swift swift/Sources/DisplayManager/WindowTransfer.swift tests/transfer.swift -o "$build_dir/transfer-tests"
"$build_dir/transfer-tests"
