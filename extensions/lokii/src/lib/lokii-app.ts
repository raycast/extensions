import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { getApplications, open } from "@raycast/api";
import { InstalledLokiiApp } from "./search-session";
import { probeLokiiSocket } from "./socket-client";

const execFileAsync = promisify(execFile);

export const LOKII_BUNDLE_ID = "com.lokii.app";
const DEFAULT_LAUNCH_WAIT_MS = 8000;
const POLL_INTERVAL_MS = 250;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function findLokiiApp(): Promise<InstalledLokiiApp | undefined> {
  try {
    const applications = await getApplications();
    const byBundleId = applications.find(
      (app) => app.bundleId === LOKII_BUNDLE_ID,
    );
    if (byBundleId) {
      return { name: byBundleId.name, path: byBundleId.path };
    }
    const byName = applications.find(
      (app) => app.name.toLowerCase() === "lokii",
    );
    if (byName) {
      return { name: byName.name, path: byName.path };
    }
  } catch {
    // Fall back to direct filesystem checks if application enumeration fails.
  }

  const candidatePaths = [
    "/Applications/Lokii.app",
    path.join(os.homedir(), "Applications", "Lokii.app"),
  ];
  for (const candidatePath of candidatePaths) {
    if (fs.existsSync(candidatePath)) {
      return { name: "Lokii", path: candidatePath };
    }
  }

  return undefined;
}

async function waitForSocketReady(
  socketPath?: string,
  timeoutMs: number = DEFAULT_LAUNCH_WAIT_MS,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ready = await probeLokiiSocket({ socketPath, timeoutMs: 300 });
    if (ready) {
      return true;
    }
    await sleep(POLL_INTERVAL_MS);
  }
  return false;
}

export async function startLokiiInBackground(
  appPath: string,
  options: { socketPath?: string; timeoutMs?: number } = {},
): Promise<boolean> {
  await execFileAsync("/usr/bin/open", [
    "-g",
    "-n",
    "-a",
    appPath,
    "--args",
    "--background",
  ]);
  return waitForSocketReady(options.socketPath, options.timeoutMs);
}

export async function launchLokiiVisibly(
  appPath: string,
  options: { socketPath?: string; timeoutMs?: number } = {},
): Promise<boolean> {
  await open(appPath);
  return waitForSocketReady(options.socketPath, options.timeoutMs);
}
