import { toggleLowPowerMode } from "./power/powerManagement";
import { runPowerModeCommand } from "./utils/powerCommands";

export default function main(): Promise<void> {
  return runPowerModeCommand(async () => {
    const enabled = await toggleLowPowerMode();
    return enabled ? "Low Power Mode enabled" : "Low Power Mode disabled";
  }, "Could not toggle Low Power Mode");
}
