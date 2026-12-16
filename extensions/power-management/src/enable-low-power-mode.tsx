import { getPowerBackend } from "./power/powerManagement";
import { PowerMode } from "./power/types";
import { runPowerModeCommand } from "./utils/powerCommands";

export default function main(): Promise<void> {
  return runPowerModeCommand(async () => {
    await getPowerBackend().setMode(PowerMode.Low, "all");
    return "Low Power Mode enabled";
  }, "Could not enable Low Power Mode");
}
