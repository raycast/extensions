import { execFile, spawn, spawnSync } from "node:child_process";
import { homedir } from "node:os";
import type { MiseLocation } from "./locate";

export class MiseOutputError extends Error {
  constructor(
    message: string,
    readonly raw: string,
  ) {
    super(message);
    this.name = "MiseOutputError";
  }
}

export class MiseExitError extends Error {
  constructor(
    readonly args: string[],
    readonly code: number | null,
    readonly stderr: string,
  ) {
    super(`mise ${args.join(" ")} exited with ${code ?? "signal"}: ${stderr.trim()}`);
    this.name = "MiseExitError";
  }
}

export type RunResult = { code: number | null; stdout: string; stderr: string };
export type RunOptions = { onLine?: (line: string) => void; signal?: AbortSignal };
export type CommandEvent = { args: string[]; code: number | null; ms: number };

let observer: ((event: CommandEvent) => void) | undefined;

export function observeCommands(next: ((event: CommandEvent) => void) | undefined): void {
  observer = next;
}

function envFor(location: MiseLocation): NodeJS.ProcessEnv {
  return { ...process.env, ...location.env };
}

function report(args: string[], code: number | null, startedAt: number): void {
  observer?.({ args, code, ms: Date.now() - startedAt });
}

// Stops a mise and everything it started, parents first so that none can move on to its next step. Killing only
// the first isn't enough: `mise outdated --global` and `mise upgrade --global` work in a second mise, and that one
// runs installers in process groups of their own.
function stopTree(root: number | undefined): void {
  if (root === undefined) return;
  const { stdout } = spawnSync("/bin/ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8" });
  const processes = (stdout ?? "").split("\n").map((line) => line.trim().split(/\s+/).map(Number));
  const tree = [root];
  // The loop also visits the children it adds.
  for (const parent of tree) for (const [pid, ppid] of processes) if (ppid === parent) tree.push(pid);
  for (const pid of tree) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // It has exited since.
    }
  }
}

export function miseJson<T>(
  location: MiseLocation,
  args: string[],
  // stderr carries the warnings of a successful run, which some commands report nowhere else.
  parse: (raw: unknown, stderr: string) => T,
  // Exit codes that still carry a report on stdout, such as the 1 `mise audit` exits with when it finds advisories.
  options: { signal?: AbortSignal; okCodes?: number[] } = {},
): Promise<T> {
  const fullArgs = [...args];
  const separator = args.indexOf("--");
  fullArgs.splice(separator < 0 ? args.length : separator, 0, "--json");
  const startedAt = Date.now();
  const signal = options.signal ?? location.signal;
  return new Promise((resolve, reject) => {
    // Added before execFile's own listener, which kills only the first mise.
    const onAbort = () => stopTree(child.pid);
    signal?.addEventListener("abort", onAbort, { once: true });
    const child = execFile(
      location.path,
      fullArgs,
      {
        cwd: homedir(),
        env: envFor(location),
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        signal,
      },
      (error, stdout, stderr) => {
        signal?.removeEventListener("abort", onAbort);
        const code = error ? (typeof error.code === "number" ? error.code : null) : 0;
        report(fullArgs, code, startedAt);
        if (error && !(code !== null && options.okCodes?.includes(code))) {
          reject(error.name === "AbortError" ? error : new MiseExitError(args, code, stderr || error.message));
          return;
        }
        let json: unknown;
        try {
          json = JSON.parse(stdout);
        } catch {
          // An accepted code can also be a plain failure: `mise audit` exits 1 without a report when it is offline.
          reject(
            error
              ? new MiseExitError(args, code, stderr)
              : new MiseOutputError(`mise ${args.join(" ")} did not return JSON`, stdout),
          );
          return;
        }
        try {
          resolve(parse(json, stderr));
        } catch (parseError) {
          reject(parseError);
        }
      },
    );
  });
}

export function runMise(location: MiseLocation, args: string[], options: RunOptions = {}): Promise<RunResult> {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn(location.path, args, {
      cwd: homedir(),
      env: envFor(location),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let pending = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr += chunk;
      pending += chunk;
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) options.onLine?.(line);
    });
    const onAbort = () => {
      // `mise run` passes the signal on to everything its tasks started, but only while their shells are alive.
      if (args[0] === "run") child.kill("SIGTERM");
      else stopTree(child.pid);
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (error) => {
      options.signal?.removeEventListener("abort", onAbort);
      reject(error);
    });
    child.on("close", (code) => {
      options.signal?.removeEventListener("abort", onAbort);
      if (pending) options.onLine?.(pending);
      report(args, code, startedAt);
      resolve({ code, stdout, stderr });
    });
  });
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}
