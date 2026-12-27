#!/bin/sh
# Runs every src/**/*.test.ts side by side, each in its own process, and prints one line for each,
# with the output of any that failed. Fails if any did.
out=$(mktemp -d) || exit 1
trap 'rm -rf "$out"' EXIT
pids=""
for t in $(find src -name '*.test.ts' | sort); do
  log="$out/$(echo "$t" | tr / _)"
  npx --yes tsx "$t" >"$log" 2>&1 &
  pids="$pids $!:$t:$log"
done
failed=0
for p in $pids; do
  pid=${p%%:*}; rest=${p#*:}; t=${rest%%:*}; log=${rest#*:}
  if wait "$pid"; then echo "ok   $t"; else echo "FAIL $t"; cat "$log"; failed=1; fi
done
exit $failed
