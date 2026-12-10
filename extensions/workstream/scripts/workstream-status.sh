#!/bin/bash

# @raycast.schemaVersion 1
# @raycast.title Workstream Status
# @raycast.mode inline
# @raycast.refreshTime 1m
# @raycast.packageName Workstream
# @raycast.icon 🌿
# @raycast.description Show active, leased, and dirty workstreams inline in Raycast.

set -euo pipefail

export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
cli="${WORKSTREAM_BIN:-$(command -v workstream || true)}"
if [[ -z "$cli" ]]; then
  search_dir="${GOPATH:-$HOME/go}"
  for path in "${GOBIN:-${search_dir%%:*}/bin}/workstream" "$HOME/go/bin/workstream" "$HOME/.local/bin/workstream"; do
    if [[ -x "$path" && -f "$path" ]]; then
      cli="$path"
      break
    fi
  done
fi
if [[ -z "$cli" || ! -x "$cli" ]]; then
  printf 'Workstream CLI not found\n'
  exit 1
fi

args=(--json)
if [[ -n "${WORKSTREAM_CONFIG:-}" ]]; then
  args+=(--config "$WORKSTREAM_CONFIG")
fi
args+=(list)

json="$("$cli" "${args[@]}" 2>/dev/null || true)"
if [[ -z "$json" ]]; then
  printf 'Workstream unavailable\n'
  exit 1
fi

if command -v jq >/dev/null 2>&1; then
  printf '%s' "$json" | jq -r '
    if .ok != true then
      "Workstream error"
    else
      (.data // []) as $s |
      ($s | length) as $total |
      ($s | map(select(.owner != "idle")) | length) as $leased |
      ($s | map(select(.owner | startswith("agent:"))) | length) as $agents |
      ($s | map(select(.clean | not)) | length) as $dirty |
      ($s | map(select(.active_repos > 0)) | length) as $active |
      if $total == 0 then
        "0 workstreams"
      else
        "\($total) streams · \($leased) leased"
        + (if $agents > 0 then " (\($agents) agent)" else "" end)
        + (if $s | all(has("active_repos")) then " · \($active) active" else "" end)
        + (if $dirty > 0 then " · \($dirty) dirty" else " · all clean" end)
      end
    end
  '
else
  printf 'Install jq for inline status\n'
fi
