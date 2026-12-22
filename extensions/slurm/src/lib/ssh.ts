import { execFile, spawn, ChildProcess } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import { getPreferenceValues } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { listHosts } from "./ssh-config";
import { SshError, makeHostNotInConfigError, makeSlurmNotFoundError, remoteHint, toSshError } from "./errors";
import { DEMO_MODE, isDemoHost, mockRunSsh } from "./demo";
import { shellQuote } from "./shell";
import { NOT_FOUND_MARK, OUT_MARK, type RemoteEnv, unwrapStderr, unwrapStdout, wrapRemote } from "./remote";

export { SshError, SshAuthError } from "./errors";

const execFileP = promisify(execFile);

const SSH_BIN = "/usr/bin/ssh";
// macOS caps unix-socket sun_path at 104 bytes; %C expands to a 40-char SHA1,
// so the prefix needs to stay short. Using ~/Library/Caches/... overflows.
const CONTROL_DIR = path.join("/tmp", `raycast-slurm-${os.userInfo().uid ?? "u"}`);
const CONTROL_PATH = path.join(CONTROL_DIR, "ssh-%C");

function controlPersist(): string {
  const prefs = getPreferenceValues<Preferences>();
  return prefs.controlPersist?.trim() || "12h";
}

async function ensureControlDir(): Promise<void> {
  await fs.mkdir(CONTROL_DIR, { recursive: true, mode: 0o700 });
}

function commonOpts(): string[] {
  return [
    "-o",
    "ControlMaster=auto",
    "-o",
    `ControlPath=${CONTROL_PATH}`,
    "-o",
    `ControlPersist=${controlPersist()}`,
    "-o",
    "ServerAliveInterval=30",
    "-o",
    "ConnectTimeout=10",
  ];
}

function baseOpts(): string[] {
  return [...commonOpts(), "-o", "BatchMode=yes"];
}

// Raycast runs the extension worker inside Raycast.app (a macOS GUI process),
// not a login shell, so it inherits the system CFLocale as a mangled string
// like `en_US@rg=…-u-ca-gregory-u-nu-latn` that Linux glibc cannot parse.
// Apple's stock /etc/ssh/ssh_config forwards it via `SendEnv LANG LC_*`, so
// every remote shell greets us with
//   bash: warning: setlocale: LC_ALL: cannot change locale (…)
// on stderr — which then surfaced as a bogus SshError. Forcing a clean POSIX
// locale means the value we forward is always valid (`C` exists on every Unix),
// so the warning never appears. Spread process.env so PATH and friends survive.
function sshEnv(): NodeJS.ProcessEnv {
  return { ...process.env, LC_ALL: "C", LANG: "C" };
}

// Hosts confirmed present in ~/.ssh/config for the lifetime of this process.
// Negative results are not memoized so the user can fix ~/.ssh/config and retry
// without restarting Raycast.
const knownHosts = new Set<string>();

async function requireHostInConfig(host: string): Promise<void> {
  if (DEMO_MODE && isDemoHost(host)) return;
  if (knownHosts.has(host)) return;
  const { hosts, state } = await listHosts();
  if (state.kind === "missing") {
    throw new SshError({
      kind: "host-not-in-config",
      host,
      title: "No ~/.ssh/config",
      message: `Cannot connect to '${host}' — your SSH config file is missing.`,
      hint: `Create ${state.path} with at least one Host entry.`,
      raw: `${state.path} does not exist`,
    });
  }
  if (state.kind === "unreadable") {
    throw new SshError({
      kind: "host-not-in-config",
      host,
      title: "Couldn't read ~/.ssh/config",
      message: state.reason,
      hint: `Fix permissions or syntax in ${state.path}.`,
      raw: state.reason,
    });
  }
  if (!hosts.some((h) => h.name === host)) {
    throw makeHostNotInConfigError(host);
  }
  knownHosts.add(host);
}

export async function isMasterUp(host: string): Promise<boolean> {
  if (DEMO_MODE && isDemoHost(host)) return true;
  await ensureControlDir();
  try {
    // No requireHostInConfig() here on purpose: `-O check` is a local-only probe
    // of the ControlPath socket, harmless for any alias, and this runs once per
    // host on the Select Clusters view. Calling requireHostInConfig would reparse
    // the whole ~/.ssh/config (Include expansion + compute per alias) once per
    // host — O(N²) work that stalls the extension thread (and the keypress
    // handler) for seconds on larger configs. Any failure here just means "down".
    await execFileP(SSH_BIN, [...baseOpts(), "-O", "check", host], { timeout: 5_000, env: sshEnv() });
    return true;
  } catch {
    return false;
  }
}

export async function openMaster(host: string): Promise<void> {
  if (DEMO_MODE && isDemoHost(host)) return;
  await ensureControlDir();
  await requireHostInConfig(host);
  try {
    await execFileP(SSH_BIN, [...baseOpts(), "-fN", host], { timeout: 30_000, env: sshEnv() });
  } catch (err) {
    throw toSshError(err, host);
  }
}

export async function closeMaster(host: string): Promise<void> {
  if (DEMO_MODE && isDemoHost(host)) return;
  await ensureControlDir();
  try {
    await execFileP(SSH_BIN, [...baseOpts(), "-O", "exit", host], { timeout: 5_000, env: sshEnv() });
  } catch {
    /* already closed */
  }
}

export type RunOpts = { timeout?: number; maxBuffer?: number };

// Environment (PATH, SLURM_CONF, …) the remote prologue had to discover to find
// `squeue` on this host — sites that ship Slurm as a module. Remembered for the
// process lifetime so only the first call pays for the login-shell search.
const learnedEnv = new Map<string, RemoteEnv>();

export async function runSsh(host: string, cmd: string, opts: RunOpts = {}): Promise<string> {
  if (DEMO_MODE && isDemoHost(host)) return mockRunSsh(host, cmd);
  await ensureControlDir();
  await requireHostInConfig(host);
  try {
    const { stdout } = await execFileP(SSH_BIN, [...baseOpts(), host, wrapRemote(cmd, learnedEnv.get(host))], {
      timeout: opts.timeout ?? 15_000,
      maxBuffer: opts.maxBuffer ?? 16 * 1024 * 1024,
      env: sshEnv(),
    });
    const { out, env } = unwrapStdout(stdout);
    if (Object.keys(env).length) learnedEnv.set(host, env);
    return out;
  } catch (err) {
    throw remoteError(err, host);
  }
}

// For long-running streams. stdin stays an open pipe we never write to: the
// remote side treats its EOF (we killed ssh) as "stop" — see streamJobMetrics.
export function spawnSsh(host: string, cmd: string): ChildProcess {
  return spawn(SSH_BIN, [...baseOpts(), host, wrapRemote(cmd, learnedEnv.get(host))], {
    stdio: ["pipe", "pipe", "pipe"],
    env: sshEnv(),
  });
}

// Classify a failed call after dropping what the user's startup files printed
// to stderr, so a `.bashrc` warning can never masquerade as the error.
// Once our marker is on stderr the login succeeded, so a "Permission denied"
// after it is a Slurm refusal (e.g. sshare under PrivateData), not an SSH auth problem.
function remoteError(err: unknown, host: string): SshError {
  let ranRemotely = false;
  let remoteStderr = "";
  if (err && typeof err === "object" && typeof (err as { stderr?: unknown }).stderr === "string") {
    const e = err as { stderr: string };
    if (e.stderr.includes(NOT_FOUND_MARK)) return makeSlurmNotFoundError(host);
    ranRemotely = e.stderr.includes(OUT_MARK);
    e.stderr = unwrapStderr(e.stderr);
    remoteStderr = e.stderr.trim();
  }
  const error = toSshError(err, host);
  if (ranRemotely && error.info.kind === "auth") {
    const message = remoteStderr.split("\n")[0] || error.info.message;
    return new SshError({
      ...error.info,
      kind: "remote-cmd",
      title: `${host}: command failed`,
      message,
      hint: remoteHint(remoteStderr),
    });
  }
  return error;
}

export function interactiveOpenMasterCmd(host: string): string {
  // Shown to the user when BatchMode auth fails (e.g. requires 2FA).
  // BatchMode=yes is omitted so ssh can prompt for password / 2FA in the terminal.
  return `ssh ${commonOpts().join(" ")} -fN ${shellQuote(host)}`;
}

// AppleScript string literals interpret `\\` and `\"`; escape backslashes
// first so we don't double-escape the slashes we just inserted.
function escapeAppleScriptString(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export async function openMasterInTerminal(host: string): Promise<void> {
  if (DEMO_MODE && isDemoHost(host)) return;
  const cmd = interactiveOpenMasterCmd(host);
  await runAppleScript(`
    tell application "Terminal"
      activate
      do script "${escapeAppleScriptString(cmd)}"
    end tell
  `);
}
