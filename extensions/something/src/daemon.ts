import { getPreferenceValues } from "@raycast/api";
import { readFileSync } from "node:fs";
import { createConnection } from "node:net";
import { homedir } from "node:os";

// Versions are semver ("MAJOR.MINOR.PATCH"): the daemon sends its release version, from
// build.zig.zon, in every response, errors included.
// The oldest daemon this extension works with: below it we refuse to talk. Raise it when the
// extension cannot do without something newer.
// 0.1.0: the config, setConfig and status commands; "issues" in search and status responses
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 1000;
const MIN_DAEMON_VERSION = "0.1.0";
// The newest daemon this extension knows. A daemon between the two works, but misses
// features, so the UI asks the user to upgrade and restart it.
export const NEWEST_DAEMON_VERSION = "0.1.0";

/** Negative if `a` is older than `b`, positive if newer, 0 if equal. Pre-release tags are ignored. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .split(/[-+]/)[0]
      .split(".")
      .map((n) => parseInt(n, 10) || 0);
  const [pa, pb] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function isOutdated(daemonVersion: string): boolean {
  return compareVersions(daemonVersion, NEWEST_DAEMON_VERSION) < 0;
}

export const home = homedir();

export function expandHome(p: string): string {
  return p === "~" || p.startsWith("~/") ? home + p.slice(1) : p;
}

export function tildify(p: string): string {
  return p === home || p.startsWith(home + "/") ? "~" + p.slice(home.length) : p;
}

export function socketPath(): string {
  return expandHome(getPreferenceValues<Preferences>().socketPath || "~/Library/Caches/something/daemon.sock");
}

export function configPath(): string {
  return expandHome(
    getPreferenceValues<Preferences>().configPath || "~/Library/Application Support/something/config.json",
  );
}

/** What the daemon indexes and how many results a query gets. The daemon owns it. */
export interface DaemonConfig {
  /** Absolute folders to index */
  include: string[];
  /** Absolute paths to leave out, or bare names to leave out wherever they appear */
  exclude: string[];
}

export interface Match {
  score: number;
  path: string;
}

/** Parts of the tree the daemon could not cover. Absent from a response when all is well. */
export interface Issues {
  /** Folders it may not open, so their files are missing from results (on macOS: no Full Disk Access) */
  unreadable: number;
  /** A few unreadable folders, shallowest first */
  samples: string[];
}

/** What every response says about the daemon itself */
export interface DaemonStatus {
  version: string;
  issues?: Issues;
}

interface Response {
  version?: string;
  error?: string;
  matches?: Match[];
  config?: DaemonConfig;
  indexing?: boolean;
  issues?: Issues;
}

function statusOf(response: Response): DaemonStatus {
  return { version: response.version ?? "0.0.0", issues: response.issues };
}

export class DaemonError extends Error {}

/** The daemon answered, but speaks a protocol older than this extension can use (or none we recognise). */
export class DaemonVersionError extends DaemonError {}

/** How long a daemon may stay silent before a request gives up */
const REQUEST_TIMEOUT_MS = 5000;

// One request per connection: send a JSON line with a "command", read one JSON line back.
function request(command: object, signal?: AbortSignal): Promise<Response> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ path: socketPath() });
    let data = "";
    let timedOut = false;
    // A daemon that accepts the connection but never answers must not leave us waiting forever
    const timer = setTimeout(() => {
      timedOut = true;
      reject(new DaemonError("The daemon did not answer in time"));
      socket.destroy();
    }, REQUEST_TIMEOUT_MS);
    signal?.addEventListener("abort", () => socket.destroy());
    socket.setEncoding("utf8");
    socket.on("connect", () => socket.end(JSON.stringify(command) + "\n"));
    socket.on("data", (chunk: string) => (data += chunk));
    socket.on("error", reject);
    socket.on("close", () => {
      clearTimeout(timer);
      if (signal?.aborted || timedOut) return;
      try {
        let response: Response;
        try {
          response = JSON.parse(data) as Response;
        } catch {
          // A daemon too old to answer in the current format
          throw new DaemonVersionError("The daemon sent a reply this extension can't read; update something-daemon");
        }
        if (typeof response.version !== "string") {
          throw new DaemonVersionError("The daemon sent no semver version; update something-daemon");
        }
        if (compareVersions(response.version, MIN_DAEMON_VERSION) < 0) {
          throw new DaemonVersionError(
            `something-daemon is v${response.version}, this extension needs v${MIN_DAEMON_VERSION} or newer; update it`,
          );
        }
        if (response.error !== undefined) throw new DaemonError(response.error);
        resolve(response);
      } catch (e) {
        reject(e);
      }
    });
  });
}

/** The "limit" preference is not what the extension can use. */
export class PreferenceError extends Error {}

/** The "Results per Search" preference: a whole number of 1 or more, 50 when left empty. */
export function resultLimit(): number {
  const text = (getPreferenceValues<Preferences>().limit ?? "").trim();
  if (text === "") return DEFAULT_LIMIT;
  if (!/^\d+$/.test(text) || Number(text) < 1) {
    throw new PreferenceError(`Results per Search must be a whole number, 1 or more (you have "${text}")`);
  }
  // The daemon caps it too; this keeps a huge number from overflowing its integer
  return Math.min(Number(text), MAX_LIMIT);
}

/** Matches for `text`, best first, and the daemon's status. How many is up to the "limit" preference. */
export async function search(text: string, signal: AbortSignal): Promise<{ matches: Match[]; status: DaemonStatus }> {
  // Before connecting, so a bad preference is reported as that, not as a daemon problem
  const limit = resultLimit();
  const response = await request({ command: "search", query: text, limit }, signal);
  return { matches: response.matches ?? [], status: statusOf(response) };
}

/** The daemon's version and issues, without searching: for a screen that has no query yet. */
export async function getStatus(): Promise<DaemonStatus> {
  return statusOf(await request({ command: "status" }));
}

/**
 * Asks the daemon to change its config; fields left out stay as they are. The daemon checks,
 * saves and applies it, and a change to the includes or excludes makes it rebuild the index.
 * Rejects with the daemon's reason when it refuses.
 */
export async function setConfig(change: Partial<DaemonConfig>): Promise<DaemonConfig> {
  const response = await request({ command: "setConfig", config: change });
  if (!response.config) throw new DaemonError("The daemon did not say what it saved");
  return response.config;
}

/** Whether the daemon is rebuilding its index. */
export async function isIndexing(): Promise<boolean> {
  return (await request({ command: "status" })).indexing === true;
}

/**
 * The daemon's config file, or undefined if there is none: the daemon has never run. The file
 * is the daemon's alone; only read it.
 */
export function readConfig(): DaemonConfig | undefined {
  let text: string;
  try {
    text = readFileSync(configPath(), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw e;
  }
  const file = JSON.parse(text) as Partial<DaemonConfig>;
  return { include: file.include ?? [], exclude: file.exclude ?? [] };
}

export function isConnectionError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException)?.code;
  return code === "ENOENT" || code === "ECONNREFUSED";
}

export function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
