import { type ChildProcessWithoutNullStreams, execFile, spawn } from "node:child_process";
import { isAbsolute } from "node:path";
import { runAppleScript as runRaycastAppleScript } from "@raycast/utils";
import { FileKitError } from "../errors";

export interface RunOptions {
  timeoutMs?: number;
  cwd?: string;
  signal?: AbortSignal;
  maxBuffer?: number;
}

export interface RunResult {
  stdout: string;
  stderr: string;
}

export class CommandError extends FileKitError {
  readonly exitCode: number | null;
  readonly stderr: string;

  constructor(message: string, exitCode: number | null, stderr: string) {
    super("command-failed", message);
    this.exitCode = exitCode;
    this.stderr = stderr;
  }
}

/**
 * Runs an executable by absolute path with an argument array. No shell is involved, so
 * arguments are never interpreted.
 */
export function runFile(file: string, args: readonly string[], options: RunOptions = {}): Promise<RunResult> {
  if (!isAbsolute(file)) {
    return Promise.reject(new Error(`runFile needs an absolute path, got ${file}`));
  }
  const timeout = options.timeoutMs ?? 15_000;
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      {
        timeout,
        cwd: options.cwd,
        signal: options.signal,
        maxBuffer: options.maxBuffer ?? 10 * 1024 * 1024,
        encoding: "utf8",
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({ stdout, stderr });
          return;
        }
        if (error.name === "AbortError") {
          reject(new FileKitError("aborted", "Cancelled"));
          return;
        }
        if ((error as { killed?: boolean }).killed && (error as { signal?: string }).signal === "SIGTERM") {
          reject(new FileKitError("timeout", `${file} took longer than ${Math.round(timeout / 1000)} s`));
          return;
        }
        const code = typeof (error as { code?: unknown }).code === "number" ? (error as { code: number }).code : null;
        reject(new CommandError(stderr.trim() || error.message, code, stderr));
      },
    );
  });
}

export const OSASCRIPT = "/usr/bin/osascript";

/**
 * Runs AppleScript with Raycast's helper. Values go in as `argv` (read with `on run argv`), never
 * spliced into the source.
 */
export async function runAppleScript(source: string, argv: readonly string[] = [], options: RunOptions = {}) {
  const out = await runRaycastAppleScript(source, [...argv], {
    timeout: options.timeoutMs ?? 10_000,
    signal: options.signal,
  });
  return out.trim();
}

export interface SpawnOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  cwd?: string;
  /** Called with each stdout line (a last line without a newline is delivered when the process ends). */
  onLine?: (line: string) => void;
  /** Written to the process's stdin, then closed. Used for secrets and large payloads, which never go in argv. */
  input?: string;
}

/** Like runFile, but streams stdout line by line (for progress) and keeps only the last 64 KB of stderr. */
export function spawnFile(
  file: string,
  args: readonly string[],
  options: SpawnOptions = {},
): Promise<{ stderr: string }> {
  if (!isAbsolute(file)) {
    return Promise.reject(new Error(`spawnFile needs an absolute path, got ${file}`));
  }
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      cwd: options.cwd,
      stdio: [options.input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    }) as ChildProcessWithoutNullStreams;
    if (options.input !== undefined) {
      child.stdin.on("error", () => undefined);
      child.stdin.end(options.input, "utf8");
    }
    let stderr = "";
    let buffer = "";
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      if (error) reject(error);
      else resolve({ stderr });
    };
    const onAbort = () => {
      child.kill("SIGTERM");
      finish(new FileKitError("aborted", "Cancelled"));
    };
    const timeout = options.timeoutMs ?? 60 * 60 * 1000;
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      finish(new FileKitError("timeout", `${file} took longer than ${Math.round(timeout / 1000)} s`));
    }, timeout);
    if (options.signal?.aborted) {
      onAbort();
      return;
    }
    options.signal?.addEventListener("abort", onAbort);
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      buffer += chunk;
      let index = buffer.indexOf("\n");
      while (index >= 0) {
        options.onLine?.(buffer.slice(0, index));
        buffer = buffer.slice(index + 1);
        index = buffer.indexOf("\n");
      }
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-65536);
    });
    child.on("error", (error) => finish(error));
    child.on("close", (code) => {
      if (buffer) options.onLine?.(buffer);
      buffer = "";
      if (code === 0) finish();
      else
        finish(
          new CommandError(
            stderr.trim().split("\n").slice(-3).join(" ") || `${file} exited with ${code}`,
            code,
            stderr,
          ),
        );
    });
  });
}
