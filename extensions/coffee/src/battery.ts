import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { execFile } from "node:child_process";
import { withMacSessionLock } from "./caffeination";

export const POWER_SOURCE_KEY = "powerSource";

export interface PowerStatus {
  onPower: boolean;
  /** The battery charge in percent; undefined on a Mac without a battery. */
  percent?: number;
}

const PMSET = "/usr/bin/pmset";
const PMSET_TIMEOUT_MS = 5000;

/** The Battery Limit in percent, or null when it is off or unsupported (Windows). */
export function getBatteryLimit(): number | null {
  if (process.platform === "win32") return null;
  const limit = Number(getPreferenceValues<Preferences>().batteryLimit);
  return Number.isInteger(limit) && limit > 0 && limit < 100 ? limit : null;
}

/** Reads the power source and the charge out of `pmset -g batt`. */
export function parsePowerStatus(output: string): PowerStatus {
  const source = /Now drawing from '([^']+)'/.exec(output)?.[1];
  if (!source) throw new Error("Cannot read the battery state");
  const percent = /^\s*-InternalBattery-\d+\b.*?\s(\d{1,3})%;/m.exec(output)?.[1];
  return {
    // A desktop Mac on a UPS reports "UPS Power".
    onPower: source !== "Battery Power",
    ...(percent !== undefined && { percent: Math.min(Number(percent), 100) }),
  };
}

export function readPowerStatus(): Promise<PowerStatus> {
  return new Promise((resolve, reject) => {
    execFile(
      PMSET,
      ["-g", "batt"],
      { encoding: "utf8", env: { ...process.env, LC_ALL: "C" }, timeout: PMSET_TIMEOUT_MS },
      (error, stdout) => {
        if (error) return reject(error);
        try {
          resolve(parsePowerStatus(stdout));
        } catch (parseError) {
          reject(parseError);
        }
      },
    );
  });
}

export function parseStoredPowerSource(value: unknown): { source: string; raycast: string } | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if (typeof parsed.source !== "string" || typeof parsed.raycast !== "string") return undefined;
    return { source: parsed.source, raycast: parsed.raycast };
  } catch {
    return undefined;
  }
}

/** Stores the current power source, so connecting the power adapter before the user stopped Coffee doesn't start it. */
export async function recordPowerSource(): Promise<void> {
  if (process.platform === "win32" || !getPreferenceValues<Preferences>().startOnPowerConnected) return;
  try {
    const { onPower } = await readPowerStatus();
    await withMacSessionLock(async () => {
      const stored = parseStoredPowerSource(await LocalStorage.getItem(POWER_SOURCE_KEY));
      // Without a stored source, the next check stores one and doesn't count it as a connection.
      if (stored) {
        await LocalStorage.setItem(
          POWER_SOURCE_KEY,
          JSON.stringify({ ...stored, source: onPower ? "power" : "battery" }),
        );
      }
    });
  } catch (error) {
    console.error("Cannot record the power source:", error);
  }
}

export function limitApplies(limit: number, power: PowerStatus, ignoreOnPower: boolean): boolean {
  if (power.percent === undefined || power.percent >= limit) return false;
  return !power.onPower || !ignoreOnPower;
}

/** The Battery Limit if it applies now, so Coffee must not caffeinate; otherwise undefined. */
export async function getBatteryBlock(): Promise<number | undefined> {
  const limit = getBatteryLimit();
  if (limit === null) return undefined;
  let power: PowerStatus;
  try {
    power = await readPowerStatus();
  } catch (error) {
    // An unreadable battery must not keep anyone from caffeinating.
    console.error("Cannot read the battery state:", error);
    return undefined;
  }
  const { ignoreBatteryLimitOnPower } = getPreferenceValues<Preferences>();
  return limitApplies(limit, power, Boolean(ignoreBatteryLimitOnPower)) ? limit : undefined;
}

export function batteryStoppedMessage(limit: number): string {
  return `Coffee stopped: battery below ${limit}%`;
}

export function batteryRefusedMessage(limit: number): string {
  return `Coffee not started: battery below ${limit}%`;
}
