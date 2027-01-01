/**
 * zsh function: reports the result of a run as a macOS notification. It runs inside the run's process,
 * so it also arrives when Raycast is closed. Usage: notify_result <logfile> <exitcode> <title>
 */
export const NOTIFY = String.raw`notify_result() {
  local body
  body="$(awk '
    /^PLAY RECAP/ { recap = 1; next }
    recap && /ok=[0-9]+/ {
      hosts++
      for (i = 2; i <= NF; i++) { split($i, kv, "="); v[kv[1]] = kv[2] }
      changed += v["changed"]
      if (v["failed"] + v["unreachable"] > 0) bad = bad (bad ? ", " : "") $1
    }
    END {
      if (bad) print "Failed on: " bad
      else if (hosts) print hosts (hosts == 1 ? " Host" : " Hosts") " ok, " changed+0 " changed"
    }' "$1")"
  [ -n "$body" ] || { [ "$2" = 0 ] && body="Done" || body="Exit code $2, see log"; }
  local icon="✅"; [ "$2" = 0 ] || icon="❌"
  osascript -e 'on run argv' -e 'display notification (item 1 of argv) with title (item 2 of argv) sound name "Glass"' -e 'end run' "$body" "$icon $3" >/dev/null 2>&1
}`;

/** ansible-playbook -i hosts playbooks/site.yml --check --diff -> "site (dry run)" */
export function runTitle(args: string[]): string {
  const playbook = args.find((a) => /\.ya?ml$/.test(a));
  const name = playbook?.match(/([^/]+)\.ya?ml$/)?.[1] ?? "Ansible";
  const tag = args.includes("--tags") ? args[args.indexOf("--tags") + 1] : undefined;
  return `${name}${tag ? ` [${tag}]` : ""}${args.includes("--check") ? " (dry run)" : ""}`;
}
