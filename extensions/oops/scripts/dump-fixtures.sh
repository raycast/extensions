#!/bin/sh
# Dumps the key map of every keyboard layout installed on this Mac into test/fixtures/layouts/,
# so the tests cover real layouts. Re-run after a macOS update: npm run fixtures
set -e
cd "$(dirname "$0")/.."
bin="$(mktemp -d)/layout-helper"
swiftc -O scripts/layout-helper.swift -o "$bin"
out=test/fixtures/layouts
rm -rf "$out" && mkdir -p "$out"
"$bin" list-installed | node -e '
  let s = ""
  process.stdin.on("data", (d) => (s += d)).on("end", () => {
    const seen = new Set()
    for (const { id, name } of JSON.parse(s)) if (!seen.has(id)) { seen.add(id); console.log(id + "\t" + name) }
  })' | while IFS="$(printf "\t")" read -r id name; do
  "$bin" map "$id" | node -e '
    let s = ""
    process.stdin.on("data", (d) => (s += d)).on("end", () =>
      process.stdout.write(JSON.stringify({ id: process.argv[1], name: process.argv[2], map: JSON.parse(s) }) + "\n"))' "$id" "$name" > "$out/$id.json" || rm -f "$out/$id.json"
done
echo "dumped $(ls "$out" | wc -l | tr -d " ") layouts into $out"
