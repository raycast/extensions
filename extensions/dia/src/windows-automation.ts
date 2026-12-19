import { environment } from "@raycast/api";
import { spawn, type ChildProcessWithoutNullStreams } from "child_process";
import { join } from "path";

export type WindowsOperation =
  | "open-extension"
  | "search-tabs"
  | "tabs"
  | "focused-tab"
  | "spaces"
  | "switch-space"
  | "focus-tab"
  | "close-tab"
  | "read-tab"
  | "new-tab"
  | "new-window"
  | "new-incognito-window";

// Keep the helper warm between listing tabs and acting on one. Only one request
// owns the pipe at a time. Never replay an action after a transport failure.
let helper: ChildProcessWithoutNullStreams | undefined;
let idle: NodeJS.Timeout | undefined;
let pending = Promise.resolve();

export function runWindowsAutomation<T>(operation: WindowsOperation, params: Record<string, unknown> = {}): Promise<T> {
  const request = Buffer.from(JSON.stringify({ ...params, operation }), "utf8").toString("base64");
  const result = pending.then(() => send<T>(request, operation === "search-tabs" ? 60000 : 15000));
  pending = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function send<T>(request: string, timeout: number): Promise<T> {
  clearTimeout(idle);
  const reuse = helper && helper.exitCode === null && !helper.killed && helper.stdin.writable;
  if (!reuse) {
    const executable = join(
      process.env.SystemRoot || "C:\\Windows",
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    );
    helper = spawn(
      executable,
      [
        "-NoProfile",
        "-NonInteractive",
        "-Sta",
        "-File",
        join(environment.assetsPath, "windows-automation.ps1"),
        "-RequestBase64",
        request,
        "-Worker",
      ],
      { windowsHide: true },
    );
    helper.stdout.setEncoding("utf8");
    helper.stderr.resume();
    const worker = helper;
    worker.stdin.on("error", () => worker.kill());
  }
  const child = helper!;
  return new Promise((resolve, reject) => {
    let output = "";
    const timer = setTimeout(
      () => fail("Dia automation timed out. Check the active space, sidebar, and requested action before refreshing."),
      timeout,
    );
    function cleanup() {
      clearTimeout(timer);
      child.off("error", unavailable);
      child.off("close", unavailable);
      child.stdout.off("data", receive);
    }
    function unavailable() {
      fail(
        "Could not run Dia's PowerShell helper. Check that Windows PowerShell is available and your script policy permits the bundled script.",
      );
    }
    function fail(message: string) {
      cleanup();
      helper = undefined;
      child.kill();
      reject(new Error(message));
    }
    function receive(chunk: string) {
      output += chunk;
      if (output.length > 2 * 1024 * 1024) return fail("Dia returned too much data.");
      if (!output.endsWith("\n")) return;
      try {
        const response = JSON.parse(output.trim()) as { ok: boolean; result: T; error?: string };
        cleanup();
        idle = setTimeout(() => {
          helper = undefined;
          child.stdin.end();
        }, 15000);
        idle.unref();
        if (response.ok) resolve(response.result);
        else reject(new Error(response.error || "Dia Windows automation failed."));
      } catch {
        unavailable();
      }
    }
    child.once("error", unavailable);
    child.once("close", unavailable);
    child.stdout.on("data", receive);
    if (reuse) child.stdin.write(request + "\n");
  });
}
