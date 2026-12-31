// Runs `atuin search` and parses its output. Kept free of @raycast/api so it
// can be tested with plain `node --test`.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const CANDIDATE_PATHS = [
  "/opt/homebrew/bin/atuin",
  "/usr/local/bin/atuin",
  join(homedir(), ".atuin/bin/atuin"),
  join(homedir(), ".cargo/bin/atuin"),
  join(homedir(), ".nix-profile/bin/atuin"),
  "/run/current-system/sw/bin/atuin",
  join(homedir(), ".local/bin/atuin"),
];

// Fields are separated by the ASCII unit separator and records by NUL
// (--print0), so commands may contain tabs and newlines.
const FIELD = "\x1f";
const FORMAT = ["{time}", "{exit}", "{duration}", "{directory}", "{host}", "{user}", "{command}"].join(FIELD);

export interface HistoryEntry {
  /** Unique within one result set; Atuin's own ID is not available from `search`. */
  key: string;
  time: Date;
  /** null when unknown, e.g. for history imported from a shell's history file. */
  exit: number | null;
  /** Atuin's human-readable duration, e.g. "1s" or "2m 3s"; null when unknown. */
  duration: string | null;
  /** null when unknown. */
  directory: string | null;
  host: string;
  user: string;
  command: string;
}

export type ExitFilter = "all" | "success" | "failure";

export interface SearchOptions {
  query: string;
  /** Omit to get every match. */
  limit?: number;
  exit?: ExitFilter;
  cwd?: string;
  /** Only commands run on this machine (`--filter-mode host`). */
  thisHostOnly?: boolean;
  /** Every run of a command, not only its latest; used for statistics. */
  includeDuplicates?: boolean;
}

export class AtuinNotFoundError extends Error {
  constructor() {
    super("Could not find the atuin binary. Install Atuin or set its path in the extension preferences.");
  }
}

export class AtuinError extends Error {
  readonly stderr: string;
  constructor(message: string, stderr: string) {
    super(message);
    this.stderr = stderr;
  }
}

export function expandHome(path: string): string {
  return path.replace(/^~(?=$|\/)/, homedir());
}

export function findAtuin(configuredPath?: string): string {
  const configured = configuredPath?.trim();
  if (configured) {
    const expanded = expandHome(configured);
    if (existsSync(expanded)) return expanded;
    throw new AtuinNotFoundError();
  }
  const found = CANDIDATE_PATHS.find((path) => existsSync(path));
  if (!found) throw new AtuinNotFoundError();
  return found;
}

export function searchArgs(options: SearchOptions): string[] {
  const { query, limit, exit = "all", cwd, thisHostOnly, includeDuplicates } = options;
  const args = ["search", "--print0", "--timezone", "+0", "--format", FORMAT];
  if (limit) args.push("--limit", String(limit));
  if (thisHostOnly) args.push("--filter-mode", "host");
  if (includeDuplicates) args.push("--include-duplicates");
  if (exit === "success") args.push("--exit", "0");
  if (exit === "failure") args.push("--exclude-exit", "0");
  if (cwd) args.push("--cwd", cwd);
  // `--` keeps a query that starts with a dash from being read as an option.
  if (query.trim()) args.push("--", query.trim());
  return args;
}

/**
 * Run atuin and return its output. Every atuin command expects the session ID
 * its shell hook sets, so one is made up when Raycast's environment has none.
 */
async function runAtuin(atuinPath: string, args: string[], timeout = 15_000) {
  try {
    return await execFileAsync(atuinPath, args, {
      timeout,
      maxBuffer: 256 * 1024 * 1024,
      env: {
        ...process.env,
        ATUIN_SESSION: process.env.ATUIN_SESSION ?? randomUUID().replace(/-/g, ""),
        NO_COLOR: "1",
      },
    });
  } catch (error) {
    const err = error as Error & { stdout?: string; stderr?: string; code?: string | number };
    if (err.code === "ENOENT") throw new AtuinNotFoundError();
    throw err;
  }
}

function toAtuinError(error: unknown): Error {
  if (error instanceof AtuinNotFoundError) return error;
  const err = error as Error & { stderr?: string };
  const stderr = (err.stderr ?? "").trim();
  return new AtuinError(firstErrorLine(stderr) || err.message, stderr);
}

export async function search(atuinPath: string, options: SearchOptions): Promise<HistoryEntry[]> {
  try {
    const { stdout } = await runAtuin(atuinPath, searchArgs(options), options.limit ? 15_000 : 60_000);
    return parseEntries(stdout);
  } catch (error) {
    const err = error as Error & { stderr?: string; code?: string | number };
    // atuin exits with 1 when nothing matches.
    if (err.code === 1 && !(err.stderr ?? "").trim()) return [];
    throw toAtuinError(error);
  }
}

export type SyncStatus =
  | { state: "logged-out" }
  | { state: "logged-in"; username?: string; lastSync?: Date; address?: string }
  /** Logged in or not, the status could not be read, e.g. when offline. */
  | { state: "unknown"; error: string };

export async function syncStatus(atuinPath: string): Promise<SyncStatus> {
  try {
    const { stdout } = await runAtuin(atuinPath, ["status"], 20_000);
    return parseSyncStatus(stdout);
  } catch (error) {
    const err = toAtuinError(error);
    if (err instanceof AtuinNotFoundError) throw err;
    if (/not logged in/i.test(err.message)) return { state: "logged-out" };
    return { state: "unknown", error: err.message };
  }
}

export function parseSyncStatus(output: string): SyncStatus {
  const field = (name: string) => output.match(new RegExp(`^${name}: (.+)$`, "m"))?.[1].trim();
  const last = field("Last sync");
  // e.g. "2026-12-02 21:30:00.123456 +00:00"
  const lastMatch = last?.match(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)(\.\d+)? ([+-]\d\d:\d\d)$/);
  return {
    state: "logged-in",
    username: field("Username"),
    address: field("Address"),
    lastSync: lastMatch ? new Date(`${lastMatch[1]}T${lastMatch[2]}${lastMatch[4]}`) : undefined,
  };
}

/** Sync with the server. Resolves with atuin's summary line; rejects when the sync failed. */
export async function syncNow(atuinPath: string): Promise<string> {
  let stdout = "";
  let stderr = "";
  try {
    ({ stdout, stderr } = await runAtuin(atuinPath, ["sync"], 120_000));
  } catch (error) {
    throw toAtuinError(error);
  }
  // atuin sync reports some failures, such as not being logged in, on stderr
  // and still exits with 0.
  const complete = stdout.match(/^Sync complete!.*$/m)?.[0];
  if (!complete && /ERROR|error/.test(stderr)) {
    const message = stderr.match(/error=(.+)$/m)?.[1] ?? firstErrorLine(stderr);
    throw new AtuinError(message, stderr);
  }
  return complete ?? "Sync complete";
}

export function parseEntries(output: string): HistoryEntry[] {
  const entries = output
    .split("\0")
    .filter((record) => record.includes(FIELD))
    .map((record, index): HistoryEntry => {
      const [time, exit, duration, directory, host, user, ...rest] = record.split(FIELD);
      const exitCode = Number(exit);
      return {
        key: String(index),
        time: new Date(time.trim().replace(" ", "T") + "Z"),
        exit: exit === "-1" || Number.isNaN(exitCode) ? null : exitCode,
        duration: duration && duration !== "0s" ? duration : null,
        directory: directory && directory !== "unknown" ? directory : null,
        host,
        user,
        command: rest.join(FIELD).replace(/\n$/, ""),
      };
    });
  // atuin's output is not reliably ordered; show newest first. Times only have
  // second precision, and within a second atuin prints the older command first.
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => b.entry.time.getTime() - a.entry.time.getTime() || b.index - a.index)
    .map(({ entry }) => entry);
}

function firstErrorLine(stderr: string): string {
  const lines = stderr
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const error = lines.find((line) => line.startsWith("Error:"));
  return (error ?? lines[0] ?? "").replace(/^Error:\s*/, "");
}

/** Show the home folder as ~ to keep paths short. */
export function tildify(path: string): string {
  const home = homedir();
  return path === home || path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
}

/** Quote a path for a POSIX shell when it needs it. */
export function shellQuote(path: string): string {
  return /^[\w@%+=:,./~-]+$/.test(path) ? path : `'${path.replace(/'/g, `'\\''`)}'`;
}
