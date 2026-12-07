import { runHotkeyAction } from "./hotkey-helper";

export default async function WakeTvCommand() {
  await runHotkeyAction("wakeup", "Wake Up");
}
