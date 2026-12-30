import { getApplications } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { readCachedAppPath, writeCachedAppPath, writeCachedState } from "./cache";
import { KLACK_BUNDLE_ID } from "./constants";
import { KlackError, toCliError } from "./errors";
import type { KlackState, SwitchName } from "./types";

const execFileAsync = promisify(execFile);
const TIMEOUT_MS = 10_000;

let binary: Promise<string> | undefined;

async function findApp(): Promise<string> {
  const apps = (await getApplications()).filter((a) => a.bundleId === KLACK_BUNDLE_ID);

  if (apps.length === 0) {
    throw new KlackError(
      "not-installed",
      "Install Klack from tryklack.com or the Mac App Store to use this extension.",
    );
  }

  for (const app of apps) {
    if (await hasCli(app.path)) {
      writeCachedAppPath(app.path);

      return app.path;
    }
  }

  throw new KlackError("needs-update", "Install Klack 2.3 or later from tryklack.com or the Mac App Store.");
}

async function hasCli(appPath: string): Promise<boolean> {
  const { stdout } = await execFileAsync("/usr/bin/defaults", [
    "read",
    join(appPath, "Contents", "Info"),
    "CFBundleShortVersionString",
  ]);

  const [major, minor = 0] = stdout.trim().split(".").map(Number);

  return major > 2 || (major === 2 && minor >= 3);
}

async function findBinary(): Promise<string> {
  const cachedPath = readCachedAppPath();
  const appPath = cachedPath && existsSync(cachedPath) && (await hasCli(cachedPath)) ? cachedPath : await findApp();

  return join(appPath, "Contents", "MacOS", "Klack");
}

export async function runKlack(...args: string[]): Promise<string> {
  binary ??= findBinary().catch((err) => {
    binary = undefined;
    throw err;
  });

  const path = await binary;

  try {
    const { stdout } = await execFileAsync(path, args, { timeout: TIMEOUT_MS });

    return stdout;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      binary = undefined;
    }

    throw toCliError(err);
  }
}

export async function getState(): Promise<KlackState> {
  const { enabled, sleeping, switch: switchName, volume } = JSON.parse(await runKlack("status", "--json"));
  const state: KlackState = { enabled, sleeping, switch: switchName, volume };

  writeCachedState(state);

  return state;
}

export const klack = {
  toggle: async () => {
    await runKlack("toggle");

    return (await getState()).enabled;
  },
  turnOn: async () => {
    await runKlack("on");

    writeCachedState({ enabled: true });
  },
  turnOff: async () => {
    await runKlack("off");

    writeCachedState({ enabled: false });
  },
  sleep: async () => {
    await runKlack("sleep");

    writeCachedState({ sleeping: true });
  },
  wakeUp: async () => {
    await runKlack("wake");

    writeCachedState({ sleeping: false });
  },
  isEnabled: async () => (await getState()).enabled,
  isSleeping: async () => (await getState()).sleeping,
  setSwitch: async (name: SwitchName) => {
    await runKlack("switch", name);

    writeCachedState({ switch: name });
  },
  currentSwitch: async () => (await getState()).switch,
  setVolume: async (value: number) => {
    const volume = Math.max(0, Math.min(100, Math.round(value)));

    await runKlack("volume", String(volume));

    writeCachedState({ volume });

    return volume;
  },
  currentVolume: async () => (await getState()).volume,
};
