// child_process helpers. spawn and execFile both work in Raycast and Tinycast (Phase 0).
// Always argument arrays, never a shell string.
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

/** macOS notification via osascript (no notification API in either host). Shows as Script Editor. */
export async function notify(title: string, message: string, subtitle = "", sound?: string): Promise<boolean> {
  const script = [
    "on run argv",
    sound
      ? `display notification (item 2 of argv) with title (item 1 of argv) subtitle (item 3 of argv) sound name "${sound.replace(/"/g, "")}"`
      : "display notification (item 2 of argv) with title (item 1 of argv) subtitle (item 3 of argv)",
    "end run",
  ];
  const r = await run("/usr/bin/osascript", [...script.flatMap((l) => ["-e", l]), title, message, subtitle], 10000);
  return r.code === 0;
}

/** Open a terminal window running a command (for claude / codex login). */
export async function runInTerminal(command: string, app: "Terminal" | "iTerm"): Promise<boolean> {
  const script =
    app === "iTerm"
      ? [
          "on run argv",
          'tell application "iTerm"',
          "activate",
          "set w to (create window with default profile)",
          "tell current session of w to write text (item 1 of argv)",
          "end tell",
          "end run",
        ]
      : ["on run argv", 'tell application "Terminal"', "activate", "do script (item 1 of argv)", "end tell", "end run"];
  const r = await run("/usr/bin/osascript", [...script.flatMap((l) => ["-e", l]), command], 10000);
  return r.code === 0;
}
