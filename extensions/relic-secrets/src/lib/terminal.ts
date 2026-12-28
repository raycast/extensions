import { Clipboard, showHUD } from "@raycast/api";
import { cliPath } from "./client";
import { commandLine } from "./shell";

/**
 * Copies an interactive Relic command, which only works in a terminal. It holds the full path,
 * because the terminal may not have the directory of the CLI in its PATH.
 */
export async function copyCommand(args: string[]): Promise<void> {
  await Clipboard.copy(commandLine([cliPath(), ...args]));
  await showHUD("Copied command. Paste it in your terminal");
}
