import { actions, commandArgs } from "./actions";
import { closeMainWindow, getPreferenceValues, showHUD } from "@raycast/api";
import { setTimeout } from "node:timers/promises";
import { resolveBinary, sendCommand } from "./client";

export async function executeAction(args: readonly string[]) {
  try {
    const binary = await resolveBinary(
      getPreferenceValues<{ binaryPath?: string }>().binaryPath,
    );
    await closeMainWindow();
    // Allow macOS to restore the previously focused app before manipulating it.
    await setTimeout(150);
    await sendCommand(binary, args);
  } catch (error) {
    await showHUD(error instanceof Error ? error.message : String(error));
  }
}

export async function runControl(id: string, target?: string) {
  try {
    const action = actions.find((item) => item.id === id);
    if (!action) throw new Error("Unknown Paneru control.");
    await executeAction(commandArgs(action, target));
  } catch (error) {
    await showHUD(error instanceof Error ? error.message : String(error));
  }
}
