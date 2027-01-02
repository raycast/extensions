import { runAppleScript } from "@raycast/utils";
import { setTimeout as sleep } from "node:timers/promises";
import { run } from "./system";
import { InstalledApp, InstallOutcome, WhenRunning } from "./types";

const QUIT_TIMEOUT_MS = 30_000;
const QUIT_SCRIPT = `on run argv
  tell application id (item 1 of argv) to quit
end run`;

export async function isRunning(appPath: string): Promise<boolean> {
  const executables = await run("/bin/ps", ["-axo", "comm="]);
  return executables.split("\n").some((executable) => executable.startsWith(`${appPath}/Contents/MacOS/`));
}

async function quit(app: InstalledApp): Promise<void> {
  await runAppleScript(QUIT_SCRIPT, [app.bundleId], { timeout: QUIT_TIMEOUT_MS });
  const deadline = Date.now() + QUIT_TIMEOUT_MS;
  while (await isRunning(app.path)) {
    if (Date.now() > deadline) throw new Error(`${app.name} did not quit`);
    await sleep(500);
  }
}

export async function open(appPath: string): Promise<void> {
  await run("/usr/bin/open", [appPath]);
}

async function reopenInBackground(app: InstalledApp): Promise<void> {
  await run("/usr/bin/open", ["-g", app.path]);
}

export async function whileQuit(
  apps: InstalledApp[],
  whenRunning: WhenRunning,
  action: () => Promise<void> | void,
): Promise<InstallOutcome> {
  const quitApps: InstalledApp[] = [];
  try {
    for (const app of apps) {
      if (!(await isRunning(app.path))) continue;
      if (whenRunning === "skip") return "skipped";
      await quit(app);
      quitApps.push(app);
    }
    await action();
    return "installed";
  } finally {
    for (const app of quitApps) await reopenInBackground(app);
  }
}
