// Talks to Nowish through nowish-cli (installed next to the Nowish app). The CLI
// starts Nowish when it isn't running and reaches it over a local API; this
// extension never touches Nowish's data directly.

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { win32 } from "node:path";

export type Current = { id: number; text: string; tags: string[]; started_at: number };
export type Status = { v: number; now_ms: number; current: Current | null };
/** "note" lines come first, as in Nowish's quick input. Any other kind is treated like "activity". */
export type Suggestion = { kind: "activity" | "tag" | "note" | (string & {}); value: string; count: number };

export type Problem = "not-found" | "turned-off" | "unreachable" | "failed";

export class CliError extends Error {
  readonly problem: Problem;
  constructor(problem: Problem, message: string) {
    super(message);
    this.problem = problem;
    this.name = "CliError";
  }
}

type Env = Record<string, string | undefined>;

/** Where the Nowish installer puts nowish-cli. */
export function defaultCliPath(
  platform: string = process.platform,
  env: Env = process.env,
  exists: (p: string) => boolean = existsSync,
): string {
  if (platform === "win32") {
    const base = env.LOCALAPPDATA ?? win32.join(env.USERPROFILE ?? "C:\\Users\\Default", "AppData", "Local");
    return win32.join(base, "Nowish", "nowish-cli.exe");
  }
  const rel = "Nowish.app/Contents/MacOS/nowish-cli";
  const system = `/Applications/${rel}`;
  if (exists(system)) return system;
  const user = env.HOME ? `${env.HOME}/Applications/${rel}` : undefined;
  return user && exists(user) ? user : system;
}

/** The path set in preferences, or the default one. */
export function resolveCliPath(
  preference: string | undefined,
  platform?: string,
  env?: Env,
  exists?: (p: string) => boolean,
): string {
  const p = preference?.trim();
  return p ? p : defaultCliPath(platform, env, exists);
}

/** "fix login bug #work" */
export function label(c: Current): string {
  return [c.text, ...c.tags.map((t) => `#${t}`)].filter(Boolean).join(" ");
}

/** "1:02:03" */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

/** How long `status`'s activity has run, `localNow - receivedAt` after it arrived. */
export function elapsed(status: Status, receivedAt: number, localNow: number): number | null {
  if (!status.current) return null;
  return status.now_ms - status.current.started_at + (localNow - receivedAt);
}

/** Maps nowish-cli's exit code to a problem the user can act on. */
export function errorFor(code: number | null, stderr: string, path: string): CliError {
  const said = stderr.trim();
  switch (code) {
    case 3:
      return new CliError("turned-off", "Turn on “Raycast & command line” in Nowish → Settings.");
    case 2:
      return new CliError("unreachable", said || "Couldn't reach Nowish.");
    default:
      return new CliError("failed", said || `nowish-cli (${path}) failed.`);
  }
}

export function parse<T>(stdout: string): T {
  try {
    return JSON.parse(stdout) as T;
  } catch {
    throw new CliError("failed", "nowish-cli sent something unexpected.");
  }
}

/** Runs `nowish-cli --json <args>` and returns its stdout. */
export function run(path: string, args: string[]): Promise<string> {
  if (!existsSync(path)) {
    return Promise.reject(new CliError("not-found", `nowish-cli isn't at ${path}.`));
  }
  return new Promise((resolve, reject) => {
    // An argument array, never a shell: the activity text is passed as it is.
    execFile(path, ["--json", ...args], { timeout: 25_000, windowsHide: true }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      const code = typeof error.code === "number" ? error.code : null;
      reject(errorFor(code, String(stderr), path));
    });
  });
}

export async function getStatus(path: string): Promise<Status> {
  return parse<Status>(await run(path, ["status"]));
}

export async function getSuggestions(path: string, text: string): Promise<Suggestion[]> {
  return parse<{ suggestions: Suggestion[] }>(await run(path, ["suggest", text])).suggestions ?? [];
}

export async function startActivity(path: string, text: string): Promise<Status> {
  return parse<Status>(await run(path, ["start", text]));
}

export async function stopTiming(path: string): Promise<void> {
  await run(path, ["stop"]);
}

/** Opens Nowish's settings window. Works even when the local API is turned off. */
export async function openSettings(path: string): Promise<void> {
  await run(path, ["settings"]);
}

/** Reads fresh status, stops whatever is running and says what it was. */
export async function stopAndDescribe(cli: string): Promise<string> {
  const status = await getStatus(cli);
  const current = status.current;
  if (!current) return "Not timing";
  await stopTiming(cli);
  return `Stopped: ${label(current)} · ${clock(status.now_ms - current.started_at)}`;
}
