import { getPreferenceValues } from "@raycast/api";
import { execFile } from "node:child_process";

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
    onPower: source === "AC Power",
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
