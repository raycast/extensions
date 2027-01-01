import { runPresetCommand } from "./presets";

export default async function Command() {
  await runPresetCommand(2);
}
