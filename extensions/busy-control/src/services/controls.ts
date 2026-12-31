import type { BusyApi } from "../api/busy-api";
import { BusyError } from "../api/errors";
import type { Brightness, DeviceMode } from "../types/display";
import { getBrightness } from "./device";

export function parsePercent(input: string): number {
  const text = input.trim().replace(/%$/, "");
  const value = Number(text);
  if (!/^\d{1,3}$/.test(text) || value > 100) {
    throw new BusyError("invalid-input", "Enter a whole number from 0 to 100.");
  }
  return value;
}

/** Sets the brightness and returns the value that the device reports afterwards. */
export async function setBrightness(api: BusyApi, value: Brightness): Promise<Brightness> {
  await api.setBrightness(value);
  return confirm("brightness", value, await getBrightness(api));
}

/** Sets the volume and returns the value that the device reports afterwards. */
export async function setVolume(api: BusyApi, value: number): Promise<number> {
  await api.setVolume(value);
  const { volume } = await api.volume();
  return confirm("volume", value, Math.round(volume));
}

/** Same effect as moving the physical switch on the BUSY Bar. */
export async function setMode(api: BusyApi, mode: DeviceMode): Promise<void> {
  await api.pressKey(mode);
}

function confirm<T>(name: string, requested: T, actual: T): T {
  if (requested !== actual) {
    throw new BusyError("http", `The ${name} is ${actual}, not ${requested}. The device did not apply the change.`);
  }
  return actual;
}
