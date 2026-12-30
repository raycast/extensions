import { createHash, randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getShortcutSettings } from "./spencer.ts";

async function writeCommandFile(directory: string, filename: string, content: string) {
  const temporary = join(directory, `.spencer-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, content, { mode: 0o755, flag: "wx" });
    await rename(temporary, join(directory, filename));
  } finally {
    await rm(temporary, { force: true });
  }
}

function quote(value: string) {
  return "'" + value.replaceAll("'", "'\"'\"'") + "'";
}

function renderShortcut(name: string) {
  const { appPaths, cliLocation, cliTimeoutSeconds, missingSpencer, startingUpPattern } = getShortcutSettings();
  return String.raw`#!/bin/bash
# @raycast.schemaVersion 1
# @raycast.title Restore ${name}
# @raycast.mode compact
# @raycast.packageName Spencer Workspaces
# @raycast.icon 🪟

set -eu
workspace=${quote(name)}
timeout_seconds=${cliTimeoutSeconds}
for app in ${appPaths.map(quote).join(" ")}; do
  cli="$app/${cliLocation}"
  [[ ! -x "$cli" ]] || break
done
if [[ ! -x "$cli" ]]; then
  printf '%s\n' ${quote(missingSpencer)}
  exit 1
fi

run_cli() {
  local output status
  # The alarm survives exec and limits the CLI process itself.
  output=$(/usr/bin/perl -e 'alarm shift; exec @ARGV or die "$!\n";' "$timeout_seconds" "$cli" "$@" 2>&1) || {
    status=$?
    if [[ "$status" == 142 ]]; then
      printf 'SpencerCLI timed out after %s seconds.\n' "$timeout_seconds"
    else
      printf '%s\n' "$output"
    fi
    return 1
  }
  printf '%s\n' "$output"
  ! /usr/bin/grep -q '^Error:' <<< "$output"
}

if ! workspaces=$(run_cli --list); then
  if ! /usr/bin/grep -Eq ${quote(startingUpPattern)} <<< "$workspaces"; then
    printf '%s\n' "$workspaces"
    exit 1
  fi
  /usr/bin/open -g "$app"
  for attempt in {1..12}; do
    /bin/sleep 0.5
    if workspaces=$(run_cli --list); then break; fi
    if [[ "$attempt" == 12 ]] || ! /usr/bin/grep -Eq ${quote(startingUpPattern)} <<< "$workspaces"; then
      printf '%s\n' "$workspaces"
      exit 1
    fi
  done
fi
if ! /usr/bin/grep -Fqx -- "  $workspace" <<< "$workspaces"; then
  printf 'Workspace "%s" is missing. Check its name in Spencer.\n' "$workspace"
  exit 1
fi
run_cli --restore "$workspace"
`;
}

export async function createShortcutCommands(directory: string, workspaceNames: string[]) {
  await mkdir(directory, { recursive: true });
  for (const name of workspaceNames) {
    const slug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40) || "workspace";
    const id = createHash("sha256").update(name).digest("hex").slice(0, 16);
    await writeCommandFile(directory, `restore-${slug}-${id}.sh`, renderShortcut(name));
  }
}
