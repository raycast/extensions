import { runHotkeyAction } from "./hotkey-helper";

export default async function ToggleMuteCommand() {
  await runHotkeyAction("mute", "Toggle Mute");
}
