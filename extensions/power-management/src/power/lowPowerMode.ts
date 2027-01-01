import { PowerMode, PowerSource, type PowerBackend } from "./types";

export async function disableLowPowerMode(backend: Pick<PowerBackend, "getProfiles" | "setMode">): Promise<void> {
  const profiles = await backend.getProfiles();
  const acMode = profiles[PowerSource.AC];
  const batteryMode = profiles[PowerSource.Battery];

  if (acMode === undefined && batteryMode === undefined) {
    throw new Error("Could not read the power profiles.");
  }

  if (acMode === PowerMode.Low && batteryMode === PowerMode.Low) {
    await backend.setMode(PowerMode.Automatic, "all");
  } else if (acMode === PowerMode.Low) {
    await backend.setMode(PowerMode.Automatic, PowerSource.AC);
  } else if (batteryMode === PowerMode.Low) {
    await backend.setMode(PowerMode.Automatic, PowerSource.Battery);
  }
}
