import { runHotkeyAction } from "./hotkey-helper";

export default async function VolumeDownCommand() {
  await runHotkeyAction("volume_down", "Volume Down");
}
