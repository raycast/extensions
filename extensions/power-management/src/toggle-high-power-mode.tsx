import { toggleHighPowerMode } from "./power/powerManagement";
import { PowerMode } from "./power/types";
import { runPowerModeCommand } from "./utils/powerCommands";

export default function main(): Promise<void> {
  return runPowerModeCommand(async () => {
    const mode = await toggleHighPowerMode();
    return mode === PowerMode.High ? "High Power Mode enabled" : "Automatic mode enabled";
  }, "Could not toggle High Power Mode");
}
