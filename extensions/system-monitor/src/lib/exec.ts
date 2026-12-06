import { execFile, spawn } from "child_process";
import { promisify } from "util";

const execFileP = promisify(execFile);

/** Generous enough for slow tools (nettop, system_profiler) while still
 *  bounding a stalled command so polling cycles cannot pile up behind it. */
const COMMAND_TIMEOUT_MS = 30_000;

/** Shell-free command execution. Uses execFile() instead of exec() to spawn
 *  binaries directly without /bin/sh, preventing zombie process accumulation. */
export const execf = async (file: string, args: string[] = [], maxBuffer?: number): Promise<string> => {
  const { stdout } = await execFileP(file, args, { timeout: COMMAND_TIMEOUT_MS, ...(maxBuffer ? { maxBuffer } : {}) });
  return String(stdout).trim();
};

/** Stream stdout and keep only the last N lines to avoid buffer overflows.
 *  Always settles: the timeout kill uses SIGKILL, and a fail-safe timer
 *  rejects if the child still has not closed shortly after the timeout
 *  (for example when a grandchild keeps stdout open). */
export const execTail = async (
  file: string,
  args: string[] = [],
  tailLines = 500,
  timeoutMs = COMMAND_TIMEOUT_MS,
): Promise<string> => {
  return new Promise((resolve, reject) => {
    const proc = spawn(file, args, { stdio: ["ignore", "pipe", "ignore"], timeout: timeoutMs, killSignal: "SIGKILL" });
    const lines: string[] = [];
    let buffer = "";
    let settled = false;
    let timedOut = false;

    const timeoutErrorMessage = `${file} timed out after ${timeoutMs}ms`;

    // Initialized at declaration (not assigned later): the bare `const`
    // declarations without an initializer did not compile, and `let` was
    // flagged by prefer-const. Neither callback references the other
    // timer; the only cross-reference is settleResolve/settleReject
    // clearing both timers, which are defined below and only called
    // after both timers exist.
    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      try {
        proc.kill("SIGKILL");
      } catch {
        // Ignore kill errors
      }
    }, timeoutMs);

    const failSafeTimer = setTimeout(() => {
      if (settled) return;
      timedOut = true;
      try {
        proc.kill("SIGKILL");
      } catch {
        // Ignore kill errors
      }
      try {
        proc.stdout.destroy();
      } catch {
        // Ignore destroy errors
      }
      settleReject(new Error(timeoutErrorMessage));
    }, timeoutMs + 5000);

    const settleResolve = (value: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutTimer);
      clearTimeout(failSafeTimer);
      resolve(value);
    };

    const settleReject = (error: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutTimer);
      clearTimeout(failSafeTimer);
      reject(error);
    };

    proc.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      const parts = buffer.split("\n");
      buffer = parts.pop() ?? "";

      for (const line of parts) {
        lines.push(line);
        if (lines.length > tailLines) {
          lines.shift();
        }
      }
    });

    proc.on("error", (error) => {
      settleReject(error);
    });

    proc.on("close", (code, signal) => {
      if (buffer.length > 0) {
        lines.push(buffer);
        if (lines.length > tailLines) {
          lines.shift();
        }
      }

      if (timedOut) {
        settleReject(new Error(timeoutErrorMessage));
        return;
      }

      if (code === null) {
        settleReject(new Error(`${file} terminated by signal ${signal}`));
        return;
      }

      if (code !== 0) {
        settleReject(new Error(`${file} exited with code ${code}`));
        return;
      }

      settleResolve(lines.join("\n").trim());
    });
  });
};
