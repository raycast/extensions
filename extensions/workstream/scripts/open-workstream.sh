#!/bin/bash

# @raycast.schemaVersion 1
# @raycast.title Open Workstream in Terminal
# @raycast.mode silent
# @raycast.packageName Workstream
# @raycast.argument1 { "type": "text", "placeholder": "Workstream Name" }
# @raycast.description Open a Workstream folder in Ghostty or Terminal.

set -euo pipefail

if [[ -z "${1:-}" ]]; then
  printf 'Enter a workstream name.\n' >&2
  exit 2
fi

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
  printf 'Workstream was not found. Install the CLI or set WORKSTREAM_BIN.\n' >&2
  exit 1
fi

if [[ -n "${WORKSTREAM_CONFIG:-}" ]]; then
  path="$("$cli" --config "$WORKSTREAM_CONFIG" path -- "$1")"
else
  path="$("$cli" path -- "$1")"
fi

if [[ -d /Applications/Ghostty.app || -d "$HOME/Applications/Ghostty.app" ]]; then
  /usr/bin/open -b com.mitchellh.ghostty "$path"
else
  /usr/bin/open -b com.apple.Terminal "$path"
fi
printf 'Opened %s\n' "$path"
