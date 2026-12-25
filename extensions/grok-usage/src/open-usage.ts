import { launchCommand, LaunchType, showHUD } from "@raycast/api";

export async function openUsage() {
  try {
    await launchCommand({ name: "usage", type: LaunchType.UserInitiated });
  } catch {
    // launchCommand rejects when the user has disabled the command, which would otherwise look like a dead click.
    await showHUD("Couldn't open Grok Usage. Check that the command is enabled in Raycast Settings.");
  }
}
