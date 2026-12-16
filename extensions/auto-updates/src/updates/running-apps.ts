import { setTimeout as sleep } from "node:timers/promises";
import { run } from "./system";
import { InstalledApp } from "./types";

const QUIT_TIMEOUT_MS = 30_000;

export async function isRunning(appPath: string): Promise<boolean> {
  const executables = await run("/bin/ps", ["-axo", "comm="]);
  return executables.split("\n").some((executable) => executable.startsWith(`${appPath}/Contents/MacOS/`));
}

async function quit(app: InstalledApp): Promise<void> {
  await run("/usr/bin/osascript", [
    "-e",
    "on run argv",
    "-e",
    "tell application id (item 1 of argv) to quit",
    "-e",
    "end run",
    app.bundleId,
  ]);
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

export async function whileQuit(apps: InstalledApp[], action: () => Promise<void>): Promise<void> {
  const quitApps: InstalledApp[] = [];
  try {
    for (const app of apps) {
      if (!(await isRunning(app.path))) continue;
      await quit(app);
      quitApps.push(app);
    }
    await action();
  } finally {
    for (const app of quitApps) await reopenInBackground(app);
  }
}
