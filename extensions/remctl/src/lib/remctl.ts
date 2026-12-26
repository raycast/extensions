import { execFile } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { getPreferenceValues } from "@raycast/api";

/** A RemCTL failure, carrying RemCTL's own error code and any JSON result it printed. */
export class RemctlError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly result?: unknown,
  ) {
    super(message);
    this.name = "RemctlError";
  }
}

/** Where people install RemCTL. */
export const INSTALL_URL = "https://github.com/viticci/remctl#install";

/** Where RemCTL puts its command, then where it did before 2.12.0. */
const DEFAULT_PATHS = ["~/.local/bin/remctl", "~/bin/remctl"];

type Resolved = { python: string; script: string };
let resolved: Resolved | undefined;

function expand(path: string) {
  return path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
}

/**
 * The protected Python the Capability Host recorded at install time. Every install has one.
 * Since 2.7.3 the command is a link into the client folder, which holds the host marker;
 * older installs keep the marker next to the script.
 */
function hostPython(script: string): string | undefined {
  for (const dir of new Set([dirname(realpathSync(script)), dirname(script)])) {
    try {
      const app = readFileSync(join(dir, ".remctl-capability-host-app"), "utf8").trim();
      const python = readFileSync(join(app, "Contents/Resources/remctl-capability-python-path"), "utf8").trim();
      if (existsSync(python)) return python;
    } catch {
      // No marker here; try the next folder.
    }
  }
  return undefined;
}

/**
 * Raycast runs extensions with a minimal PATH, where python3 is macOS's 3.9.
 * RemCTL needs 3.10+, so pick an interpreter explicitly.
 */
export function resolveRemctl(): Resolved {
  if (resolved) return resolved;
  const prefs = getPreferenceValues<Preferences>();
  const paths = (prefs.remctlPath?.trim() ? [prefs.remctlPath.trim()] : DEFAULT_PATHS).map(expand);
  const script = paths.find((path) => existsSync(path)) ?? paths[0];
  if (!existsSync(script)) {
    throw new RemctlError(
      `RemCTL isn't installed at ${script}. Install it from ${INSTALL_URL}, or set its path in the extension's preferences.`,
      "remctl_missing",
    );
  }
  const candidates = [
    prefs.pythonPath?.trim() ? expand(prefs.pythonPath.trim()) : undefined,
    hostPython(script),
    "/opt/homebrew/bin/python3",
    "/usr/local/bin/python3",
  ];
  const python = candidates.find((path): path is string => !!path && existsSync(path));
  if (!python) {
    throw new RemctlError("No Python 3.10 or later was found. Set one in preferences.", "python_missing");
  }
  resolved = { python, script };
  return resolved;
}

export type RunResult = { exitCode: number; stdout: string; stderr: string; json?: unknown };

function parseJSON(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    // Some commands print progress lines before a final JSON line.
    const last = trimmed.split("\n").pop() ?? "";
    try {
      return JSON.parse(last);
    } catch {
      return undefined;
    }
  }
}

/**
 * Run remctl with exact argv items (no shell). Never throws for a nonzero exit.
 * RemCTL itself retries while its Capability Host is busy.
 */
export function runRemctl(args: string[], options: { input?: string; timeoutMs?: number } = {}): Promise<RunResult> {
  const { python, script } = resolveRemctl();
  const argv = args.includes("--json") ? args : [...args, "--json"];
  return new Promise((resolve, reject) => {
    const child = execFile(
      python,
      [script, ...argv],
      {
        maxBuffer: 64 * 1024 * 1024,
        timeout: options.timeoutMs ?? 150_000,
        env: {
          ...process.env,
          PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? "/usr/bin:/bin"}`,
          NO_COLOR: "1",
          REMCTL_SKIP_ONBOARD: "1",
        },
      },
      (error, stdout, stderr) => {
        const exitCode = error ? (typeof error.code === "number" ? error.code : -1) : 0;
        if (error && exitCode === -1 && !stdout && !stderr) {
          reject(new RemctlError(`RemCTL couldn't run: ${error.message}`, "spawn_failed"));
          return;
        }
        resolve({ exitCode, stdout, stderr, json: parseJSON(stdout) });
      },
    );
    if (options.input !== undefined) child.stdin?.end(options.input);
    else child.stdin?.end();
  });
}

/**
 * RemCTL prints `{"status": "error", "code", "message"}` on stderr, except when the
 * Capability Host itself fails: then it prints `Error: RemCTL Capability Host [code]: message`.
 */
export function errorFrom(result: RunResult): RemctlError {
  const parsed = parseJSON(result.stderr) as { code?: string; message?: string; error?: string } | undefined;
  const host = result.stderr.match(/^Error: RemCTL Capability Host \[([a-z_]+)\]: /m);
  if (!parsed && host) {
    // Keep every line: an uncertain write adds "The request may have run…".
    const message = result.stderr.slice((host.index ?? 0) + host[0].length).trim();
    return new RemctlError(message, host[1], result.json);
  }
  const message =
    parsed?.message ??
    parsed?.error ??
    (result.json as { message?: string; error?: string } | undefined)?.message ??
    (result.json as { error?: string } | undefined)?.error ??
    (result.stderr.trim().split("\n").pop() || `remctl exited with ${result.exitCode}`);
  return new RemctlError(message, parsed?.code, result.json);
}

/** Run remctl and return its JSON output, or throw a RemctlError. */
export async function remctl<T = unknown>(
  args: string[],
  options?: { input?: string; timeoutMs?: number },
): Promise<T> {
  const result = await runRemctl(args, options);
  if (result.exitCode !== 0) throw errorFrom(result);
  return (result.json ?? {}) as T;
}

/** The workspace API: RemCTL's bounded read for its desktop clients. */
export function workspace<T = unknown>(request: Record<string, unknown>): Promise<T> {
  return remctl<T>(["workspace", "--request", JSON.stringify(request)]);
}

export function privateFeaturesEnabled() {
  return getPreferenceValues<Preferences>().privateFeatures !== false;
}

/** Paths to helpers installed next to the remctl script. */
export function helperPath(name: string) {
  return join(dirname(resolveRemctl().script), name);
}
