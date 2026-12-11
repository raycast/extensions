import { disableLowPowerMode } from "./lowPowerMode";
import { macOSPowerBackend } from "./macos/backend";
import { PowerMode, type PowerBackend } from "./types";

export function getPowerBackend(): PowerBackend {
  if (process.platform === "darwin") return macOSPowerBackend;
  throw new Error("Power Management is unavailable on this operating system.");
}

export async function isLowPowerModeEnabled(): Promise<boolean> {
  const mode = await getPowerBackend().getActiveMode();
  if (mode === undefined) throw new Error("Could not read the current Low Power Mode setting.");
  return mode === PowerMode.Low;
}

export async function toggleLowPowerMode(): Promise<boolean> {
  const backend = getPowerBackend();

  if (await isLowPowerModeEnabled()) {
    await disableLowPowerMode(backend);
    return false;
  }

  await backend.setMode(PowerMode.Low, "all");
  return true;
}

export async function toggleHighPowerMode(): Promise<PowerMode.High | PowerMode.Automatic> {
  const backend = getPowerBackend();
  const powerSource = await backend.getPowerSource();
  if (powerSource === undefined) throw new Error("Could not identify the current power source.");

  const supportedModes = await backend.getSupportedModes(powerSource);
  if (!supportedModes.includes(PowerMode.High)) {
    throw new Error("High Power Mode is unavailable for the current power source.");
  }

  const profiles = await backend.getProfiles();
  const mode = profiles[powerSource];
  if (mode === undefined) throw new Error("Could not read the current power mode.");

  const nextMode = mode === PowerMode.High ? PowerMode.Automatic : PowerMode.High;
  await backend.setMode(nextMode, powerSource);
  return nextMode;
}
