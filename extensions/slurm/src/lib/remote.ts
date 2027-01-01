// The remote side of every SSH call: a small POSIX `sh` prologue that makes
// stock Slurm output parseable no matter how the user's account is set up.
//
// Why it exists — each of these broke parsing on some real cluster:
//   • Login shells differ (bash, zsh, tcsh, fish). Our commands use POSIX `;`,
//     `||` and `2>/dev/null`, so they always run under `sh`, never the login shell.
//   • Startup files print to stdout (banners, `module` chatter, conda notices)
//     even for non-interactive sessions. Everything before OUT_MARK is dropped.
//   • Users export Slurm's own output knobs: SLURM_TIME_FORMAT changes every
//     timestamp, SLURM_CLUSTERS makes squeue prepend "CLUSTER: x" lines,
//     SQUEUE_SORT / SQUEUE_STATES / … change what squeue returns. All cleared.
//   • Some sites only provide Slurm via `module load slurm` or a login profile,
//     so `squeue` isn't on a non-interactive PATH. We look in the usual install
//     prefixes, then ask a login shell (with `module load slurm`) for its PATH,
//     and report that environment back so later calls skip the search.
//
// The script is shipped base64-encoded inside `sh -c '…'`: base64 has no
// characters any shell treats specially, so the quoting survives every login
// shell unchanged.

import { shellQuote } from "./shell";

export const OUT_MARK = "__RAYCAST_SLURM_OUT__";
export const NOT_FOUND_MARK = "__RAYCAST_SLURM_NOT_FOUND__";
const ENV_MARK = "__RAYCAST_SLURM_ENV__";

// Variables that change what Slurm's client commands print. SLURM_CONF is
// deliberately absent: it points at the cluster's config and must survive.
const OUTPUT_VARS = [
  "SLURM_CLUSTERS",
  "SLURM_TIME_FORMAT",
  "SQUEUE_ACCOUNT",
  "SQUEUE_ALL",
  "SQUEUE_ARRAY",
  "SQUEUE_ARRAY_UNIQUE",
  "SQUEUE_FEDERATION",
  "SQUEUE_FORMAT",
  "SQUEUE_FORMAT2",
  "SQUEUE_LICENSES",
  "SQUEUE_LOCAL",
  "SQUEUE_NAMES",
  "SQUEUE_PARTITION",
  "SQUEUE_PRIORITY",
  "SQUEUE_QOS",
  "SQUEUE_SIBLING",
  "SQUEUE_SORT",
  "SQUEUE_STATES",
  "SQUEUE_USERS",
  "SPRIO_FORMAT",
  "SPRIO_PARTITION",
  "SACCT_FORMAT",
  "SACCT_FEDERATION",
  "SACCT_LOCAL",
  "SINFO_FORMAT",
  "SINFO_PARTITION",
  "SINFO_SORT",
];

// Where Slurm commonly lives when it isn't on the default PATH.
const SLURM_PREFIXES = ["/opt/slurm/bin", "/opt/slurm/current/bin", "/usr/local/slurm/bin", "/usr/local/bin"];

/** Environment learned on an earlier call (PATH etc. that made `squeue` resolvable). */
export type RemoteEnv = Record<string, string>;

export function remoteScript(cmd: string, env: RemoteEnv = {}): string {
  const lines: string[] = [];
  for (const [k, v] of Object.entries(env)) lines.push(`${k}=${shellQuote(v)}; export ${k}`);
  lines.push(
    `found=`,
    `if ! command -v squeue >/dev/null 2>&1; then`,
    `  for d in ${SLURM_PREFIXES.join(" ")}; do`,
    `    if [ -x "$d/squeue" ]; then PATH="$d:$PATH"; export PATH; found=prefix; break; fi`,
    `  done`,
    `fi`,
    `if ! command -v squeue >/dev/null 2>&1; then`,
    `  for s in bash zsh sh; do`,
    `    command -v "$s" >/dev/null 2>&1 || continue`,
    // A login shell runs /etc/profile(.d) — where Lmod/Environment Modules define
    // `module` — and the user's profile. Only marker lines are trusted from it.
    `    e=$("$s" -lc 'command -v squeue >/dev/null 2>&1 || module load slurm >/dev/null 2>&1; command -v squeue >/dev/null 2>&1 && printf "__P=%s\\n__C=%s\\n__L=%s\\n" "$PATH" "\${SLURM_CONF:-}" "\${LD_LIBRARY_PATH:-}"' </dev/null 2>/dev/null)`,
    `    p=$(printf '%s\\n' "$e" | sed -n 's/^__P=//p' | tail -n 1)`,
    `    [ -n "$p" ] || continue`,
    `    PATH=$p; export PATH`,
    `    c=$(printf '%s\\n' "$e" | sed -n 's/^__C=//p' | tail -n 1); if [ -n "$c" ]; then SLURM_CONF=$c; export SLURM_CONF; fi`,
    `    l=$(printf '%s\\n' "$e" | sed -n 's/^__L=//p' | tail -n 1); if [ -n "$l" ]; then LD_LIBRARY_PATH=$l; export LD_LIBRARY_PATH; fi`,
    `    found=login; break`,
    `  done`,
    `fi`,
    `if ! command -v squeue >/dev/null 2>&1; then echo ${NOT_FOUND_MARK} >&2; exit 127; fi`,
    `if [ -n "$found" ]; then`,
    `  printf '${ENV_MARK} PATH=%s\\n' "$PATH"`,
    `  [ -n "\${SLURM_CONF:-}" ] && printf '${ENV_MARK} SLURM_CONF=%s\\n' "$SLURM_CONF"`,
    `  [ -n "\${LD_LIBRARY_PATH:-}" ] && printf '${ENV_MARK} LD_LIBRARY_PATH=%s\\n' "$LD_LIBRARY_PATH"`,
    `fi`,
    `unset ${OUTPUT_VARS.join(" ")}`,
    `SLURM_TIME_FORMAT=standard; LC_ALL=C; LANG=C; export SLURM_TIME_FORMAT LC_ALL LANG`,
    `echo ${OUT_MARK}; echo ${OUT_MARK} >&2`,
    cmd,
  );
  return lines.join("\n");
}

/** The command line handed to ssh: runs `remoteScript` under `sh` whatever the login shell. */
export function wrapRemote(cmd: string, env: RemoteEnv = {}): string {
  const b64 = Buffer.from(remoteScript(cmd, env)).toString("base64");
  return `sh -c 'eval "$(echo ${b64} | base64 -d)"'`;
}

/** Splits wrapped stdout into the command's own output and any environment the prologue learned. */
export function unwrapStdout(stdout: string): { out: string; env: RemoteEnv } {
  const env: RemoteEnv = {};
  const idx = markerIndex(stdout);
  const head = idx < 0 ? "" : stdout.slice(0, idx);
  for (const line of head.split("\n")) {
    const m = new RegExp(`^${ENV_MARK} ([A-Z_]+)=(.*)$`).exec(line);
    if (m) env[m[1]] = m[2];
  }
  return { out: idx < 0 ? stdout : stdout.slice(idx + OUT_MARK.length + 1), env };
}

/** Drops whatever startup files printed to stderr before our command started. */
export function unwrapStderr(stderr: string): string {
  const idx = markerIndex(stderr);
  return idx < 0 ? stderr : stderr.slice(idx + OUT_MARK.length + 1);
}

function markerIndex(s: string): number {
  if (s.startsWith(`${OUT_MARK}\n`)) return 0;
  const i = s.indexOf(`\n${OUT_MARK}\n`);
  return i < 0 ? -1 : i + 1;
}
