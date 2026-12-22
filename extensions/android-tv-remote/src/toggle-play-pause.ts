import { runHotkeyAction } from "./hotkey-helper";

export default async function TogglePlayPauseCommand() {
  await runHotkeyAction("play_pause", "Play / Pause");
}
