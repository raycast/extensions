import { disableLowPowerMode } from "./power/lowPowerMode";
import { getPowerBackend } from "./power/powerManagement";
import { runPowerModeCommand } from "./utils/powerCommands";

export default function main(): Promise<void> {
  return runPowerModeCommand(async () => {
    await disableLowPowerMode(getPowerBackend());
    return "Low Power Mode disabled";
  }, "Could not disable Low Power Mode");
}
