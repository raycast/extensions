import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { accessSync, constants } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  AndroidDevice,
  BootedSimulator,
  InstalledIosApp,
  PhysicalIosDevice,
  parseAdbDevicesOutput,
  parseDevicectlApps,
  parseDevicectlDevices,
  parseSimctlBootedDevices,
} from "./device-parsers";
import { shellQuote } from "./url";

const execFileAsync = promisify(execFile);
const XCRUN_PATH = "/usr/bin/xcrun";

export interface TargetSummary {
  simulators: BootedSimulator[];
  physicalIos: PhysicalIosDevice[];
  android: AndroidDevice[];
  adbAvailable: boolean;
}

function isExecutable(filePath: string): boolean {
  try {
    accessSync(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function resolveAdbBinary(): string | null {
  const pathEnv = process.env.PATH ?? "";
  const candidates = [
    ...pathEnv
      .split(path.delimiter)
      .filter((dir) => dir.length > 0)
      .map((dir) => path.join(dir, "adb")),
    path.join(
      os.homedir(),
      "Library",
      "Android",
      "sdk",
      "platform-tools",
      "adb",
    ),
    "/opt/homebrew/bin/adb",
    "/usr/local/bin/adb",
  ];

  for (const candidate of candidates) {
    if (isExecutable(candidate)) {
      return candidate;
    }
  }
  return null;
}

function extractCommandError(error: unknown, fallback: string): string {
  if (error && typeof error === "object") {
    const errObj = error as {
      stderr?: unknown;
      stdout?: unknown;
      message?: unknown;
    };
    const stderr =
      typeof errObj.stderr === "string" ? errObj.stderr.trim() : "";
    if (stderr.length > 0) {
      const firstMeaningful = stderr
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0);
      if (firstMeaningful) {
        return firstMeaningful;
      }
    }
    if (
      typeof errObj.message === "string" &&
      errObj.message.trim().length > 0
    ) {
      return errObj.message.trim();
    }
  }
  return fallback;
}

export async function listBootedIosSimulators(): Promise<BootedSimulator[]> {
  try {
    const { stdout } = await execFileAsync(
      XCRUN_PATH,
      ["simctl", "list", "devices", "booted", "-j"],
      {
        timeout: 5000,
        maxBuffer: 4 * 1024 * 1024,
      },
    );
    return parseSimctlBootedDevices(stdout);
  } catch {
    return [];
  }
}

export async function openInBootedIosSimulator(url: string): Promise<void> {
  try {
    await execFileAsync(XCRUN_PATH, ["simctl", "openurl", "booted", url], {
      timeout: 10000,
    });
  } catch (error) {
    const detail = extractCommandError(error, "No booted iOS simulator found.");
    if (detail.includes("No devices are booted")) {
      throw new Error("No iOS Simulator is booted. Start a simulator first.");
    }
    throw new Error(detail);
  }
}

export async function openInSpecificIosSimulator(
  udid: string,
  url: string,
): Promise<void> {
  try {
    await execFileAsync(XCRUN_PATH, ["simctl", "openurl", udid, url], {
      timeout: 10000,
    });
  } catch (error) {
    throw new Error(
      extractCommandError(
        error,
        "Failed to open URL in selected iOS Simulator.",
      ),
    );
  }
}

export async function listAndroidDevices(): Promise<{
  adbAvailable: boolean;
  devices: AndroidDevice[];
}> {
  const adbPath = resolveAdbBinary();
  if (!adbPath) {
    return { adbAvailable: false, devices: [] };
  }
  try {
    const { stdout } = await execFileAsync(adbPath, ["devices", "-l"], {
      timeout: 4000,
      maxBuffer: 1024 * 1024,
    });
    return {
      adbAvailable: true,
      devices: parseAdbDevicesOutput(stdout),
    };
  } catch {
    return { adbAvailable: true, devices: [] };
  }
}

export async function openInAndroidDevice(
  url: string,
  serial?: string,
): Promise<void> {
  const adbPath = resolveAdbBinary();
  if (!adbPath) {
    throw new Error(
      "adb not found. Install Android platform-tools or add adb to PATH.",
    );
  }
  const args = [
    ...(serial ? ["-s", serial] : []),
    "shell",
    "am",
    "start",
    "-a",
    "android.intent.action.VIEW",
    "-d",
    shellQuote(url),
  ];

  try {
    await execFileAsync(adbPath, args, { timeout: 10000 });
  } catch (error) {
    const detail = extractCommandError(
      error,
      "Failed to open URL on Android device.",
    );
    if (detail.includes("no devices/emulators found")) {
      throw new Error("No Android emulator or device connected.");
    }
    throw new Error(detail);
  }
}

async function runDevicectlJson(
  args: string[],
  timeoutMs = 10000,
): Promise<string> {
  const tmpFile = path.join(
    os.tmpdir(),
    `mobile-deeplinks-devicectl-${randomUUID()}.json`,
  );
  try {
    await execFileAsync(
      XCRUN_PATH,
      ["devicectl", ...args, "--json-output", tmpFile],
      {
        timeout: timeoutMs,
        maxBuffer: 10 * 1024 * 1024,
      },
    );
    return await readFile(tmpFile, "utf8");
  } finally {
    await rm(tmpFile, { force: true }).catch(() => {});
  }
}

export async function listConnectedPhysicalIosDevices(): Promise<
  PhysicalIosDevice[]
> {
  try {
    const jsonText = await runDevicectlJson(["list", "devices"], 6000);
    return parseDevicectlDevices(jsonText);
  } catch {
    return [];
  }
}

export async function listInstalledIosApps(
  deviceIdentifier: string,
  includeDefaultApps = true,
): Promise<InstalledIosApp[]> {
  const args = ["device", "info", "apps", "--device", deviceIdentifier];
  if (includeDefaultApps) {
    args.push("--include-default-apps");
  }
  const jsonText = await runDevicectlJson(args, 15000);
  return parseDevicectlApps(jsonText);
}

export async function openOnPhysicalIosDevice(
  deviceIdentifier: string,
  bundleId: string,
  url: string,
): Promise<void> {
  try {
    await execFileAsync(
      XCRUN_PATH,
      [
        "devicectl",
        "device",
        "process",
        "launch",
        "--device",
        deviceIdentifier,
        "--payload-url",
        url,
        bundleId,
      ],
      { timeout: 15000 },
    );
  } catch (error) {
    throw new Error(
      extractCommandError(
        error,
        `Failed to launch ${bundleId} on the physical iPhone. Make sure the device is unlocked and paired.`,
      ),
    );
  }
}

export async function fetchTargetSummary(): Promise<TargetSummary> {
  const [simulators, physicalIos, androidInfo] = await Promise.all([
    listBootedIosSimulators(),
    listConnectedPhysicalIosDevices(),
    listAndroidDevices(),
  ]);

  return {
    simulators,
    physicalIos,
    android: androidInfo.devices,
    adbAvailable: androidInfo.adbAvailable,
  };
}
