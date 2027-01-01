import { runHotkeyAction } from "./hotkey-helper";

export default async function SleepTvCommand() {
  await runHotkeyAction("sleep", "Sleep");
}
