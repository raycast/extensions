import { runHotkeyAction } from "./hotkey-helper";

export default async function VolumeUpCommand() {
  await runHotkeyAction("volume_up", "Volume Up");
}
