import { environment, showHUD, showToast, Toast } from "@raycast/api";
import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Action } from "../assets/lens.mts";

const execute = promisify(execFile);

export async function executeLens(action: Action, seconds = "") {
  try {
    await mkdir(environment.supportPath, { recursive: true, mode: 0o700 });
    // The timer takes the same lock, so it cannot hide a preview being extended or pinned.
    const { stdout } = await execute(
      "/usr/bin/lockf",
      ["-k", "-t", "5", "lens.lock", process.execPath, join(environment.assetsPath, "worker.mts"), action, seconds],
      { cwd: environment.supportPath, timeout: 12000 }
    );
    return stdout.trim();
  } catch (error) {
    const message = error instanceof Error && "stdout" in error ? String(error.stdout).trim() : "";
    if (!message) console.error(error);
    throw new Error(message || "Open Bazecor and try the command again.");
  }
}

export async function run(action: Exclude<Action, "status">, seconds = "") {
  try {
    await showHUD(await executeLens(action, seconds), { clearRootSearch: true });
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Layer Lens",
      message: error instanceof Error ? error.message : "Could not run the command.",
    });
  }
}
