// child_process helpers. spawn and execFile both work in Raycast and Tinycast (Phase 0).
// Always argument arrays, never a shell string.
import { runAppleScript } from "@raycast/utils";
import * as cp from "child_process";

export type RunResult = { code: number | null; stdout: string; stderr: string; ms: number; error?: string };

export function run(
  file: string,
  args: string[],
  timeoutMs = 20000,
  env?: Record<string, string>,
  maxBytes = 4_000_000,
): Promise<RunResult> {
  const t0 = Date.now();
  return new Promise((resolve) => {
    let stdout = "",
      stderr = "",
      done = false;
    let child: cp.ChildProcess | undefined;
    const finish = (r: Omit<RunResult, "ms">) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ ...r, ms: Date.now() - t0 });
    };
    const timer = setTimeout(() => {
      try {
        child?.kill();
      } catch {
        /* ignore */
      }
      finish({ code: null, stdout, stderr, error: `timed out after ${timeoutMs}ms` });
    }, timeoutMs);
    try {
      child = cp.spawn(file, args, { stdio: ["ignore", "pipe", "pipe"], ...(env ? { env } : {}) });
    } catch (e) {
      finish({ code: null, stdout, stderr, error: String(e) });
      return;
    }
    child.stdout?.on("data", (d) => {
      if (stdout.length < maxBytes) stdout += String(d);
    });
    child.stderr?.on("data", (d) => {
      if (stderr.length < maxBytes) stderr += String(d);
    });
    child.on("error", (e) => finish({ code: null, stdout, stderr, error: String(e) }));
    child.on("close", (code) => finish({ code, stdout, stderr }));
  });
}

/** macOS notification through AppleScript (no notification API in either host). Shows as Script Editor. */
export async function notify(title: string, message: string, subtitle = "", sound?: string): Promise<boolean> {
  const show = "display notification (item 2 of argv) with title (item 1 of argv) subtitle (item 3 of argv)";
  const script = ["on run argv", sound ? `${show} sound name "${sound.replace(/"/g, "")}"` : show, "end run"].join(
    "\n",
  );
  try {
    await runAppleScript(script, [title, message, subtitle], { timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}
