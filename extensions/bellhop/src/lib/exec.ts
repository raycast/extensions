import { execFile } from "node:child_process";

/**
 * Process completion, including separate handling for a timeout, a spawn failure and a
 * nonzero exit.
 */
export type RunResult = {
  /** Exit status, or null when the process never started or was killed. */
  code: number | null;
  stdout: string;
  stderr: string;
  /** True when the process was killed for exceeding its timeout. */
  timedOut: boolean;
  /** Error code when the binary could not be run at all (for example ENOENT). */
  spawnError?: string;
};

/** Per-invocation deadline. A missing timeout selects the bounded default. */
export type RunOptions = { timeoutMs?: number };

/**
 * Runs one binary directly: no shell, no AppleScript. Injectable so tests can
 * observe every subprocess the engine starts.
 */
export type Runner = (
  file: string,
  args: readonly string[],
  options?: RunOptions,
) => Promise<RunResult>;

/** Maximum wall time for a helper without a more specific deadline. */
export const DEFAULT_TIMEOUT_MS = 5000;

/** Never rejects: every way a subprocess can fail is described by the result. */
export const run: Runner = (file, args, options = {}) =>
  new Promise((resolve) => {
    try {
      execFile(
        file,
        [...args],
        {
          timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
          killSignal: "SIGKILL",
          maxBuffer: 16 * 1024 * 1024,
          encoding: "utf8",
        },
        (error, stdout, stderr) => {
          if (!error) {
            resolve({ code: 0, stdout, stderr, timedOut: false });
            return;
          }
          const code: unknown = error.code;
          resolve({
            code: typeof code === "number" ? code : null,
            stdout: stdout ?? "",
            stderr: stderr ?? "",
            timedOut: error.killed === true,
            spawnError: typeof code === "string" ? code : undefined,
          });
        },
      );
    } catch (error) {
      resolve({
        code: null,
        stdout: "",
        stderr: error instanceof Error ? error.message : String(error),
        timedOut: false,
        spawnError: "EINVAL",
      });
    }
  });

/** First meaningful line of a failed command, for user-facing messages. */
export function describeFailure(result: RunResult, binary: string): string {
  if (result.spawnError === "ENOENT") return `${binary} is not available`;
  if (result.timedOut) return `${binary} timed out`;
  const line = result.stderr
    .split("\n")
    .map((entry) => entry.trim())
    .find((entry) => entry.length > 0);
  if (line) {
    // sqlite3 prints, for example, "Error: stepping, database is locked (5)".
    return line
      .replace(/^(Runtime error|Parse error|Error)( near line \d+)?:\s*/i, "")
      .replace(/^(in prepare|stepping),\s*/i, "")
      .replace(/\s*\(\d+\)$/, "");
  }
  if (result.spawnError) return `${binary} failed (${result.spawnError})`;
  return `${binary} exited with status ${result.code ?? "unknown"}`;
}
