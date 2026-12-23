#!/bin/bash
set -eu

app_path=${SPENCER_APP_PATH:-/Applications/Spencer.app}
cli="$app_path/Contents/MacOS/SpencerCLI"
if [[ ! -x "$cli" && -z ${SPENCER_APP_PATH:-} ]]; then
  app_path="$HOME/Applications/Spencer.app"
  cli="$app_path/Contents/MacOS/SpencerCLI"
fi
if [[ ! -x "$cli" ]]; then
  printf '%s\n' 'Install a version of Spencer that includes SpencerCLI in Applications.' >&2
  exit 1
fi

run_cli() {
  local output
  if ! output=$("$cli" "$@" 2>&1) || [[ "$output" == Error:* || "$output" == *$'\n'Error:* ]]; then
    printf '%s\n' "${output:-SpencerCLI failed without a message.}" >&2
    return 1
  fi
  printf '%s\n' "$output"
}

list_workspaces() {
  local result attempt
  if result=$(run_cli --list 2>&1); then
    printf '%s\n' "$result"
    return
  fi
  case "$result" in
    'Error: Spencer is not running.'*|'Error: Failed to get layouts list'*)
      /usr/bin/open -g "$app_path" || return 1
      for attempt in {1..12}; do
        /bin/sleep 0.5
        if result=$(run_cli --list 2>&1); then
          printf '%s\n' "$result"
          return
        fi
      done
      ;;
  esac
  printf '%s\n' "$result" >&2
  return 1
}

case "$#:${1:-}" in
  1:list)
    list_workspaces
    ;;
  2:restore)
    workspace=$2
    workspaces=$(list_workspaces)
    if ! /usr/bin/grep -Fqx -- "  $workspace" <<< "$workspaces"; then
      printf 'Workspace "%s" is missing. Check its name in Spencer.\n' "$workspace" >&2
      exit 1
    fi
    run_cli --restore "$workspace"
    ;;
  *)
    printf '%s\n' 'Usage: spencer.sh list | restore "Workspace Name"' >&2
    exit 2
    ;;
esac
