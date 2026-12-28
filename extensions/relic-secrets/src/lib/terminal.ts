import { Clipboard, getPreferenceValues, showHUD } from "@raycast/api";
import { cliPath } from "./client";
import { commandLine } from "./shell";

/** Copies an interactive Relic command, which only works in a terminal. */
export async function copyCommand(args: string[]): Promise<void> {
  const executable = getPreferenceValues<Preferences>().cliPath ? cliPath() : "relic";
  await Clipboard.copy(commandLine([executable, ...args]));
  await showHUD("Copied command. Paste it in your terminal");
}
