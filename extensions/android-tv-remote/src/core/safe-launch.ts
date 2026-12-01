import { launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

/**
 * Safely launches an intra-extension Raycast command, surfacing a standard failure toast
 * if the target command is disabled in Raycast Preferences or fails to start.
 */
export async function safeLaunchCommand(
  options: Parameters<typeof launchCommand>[0],
  failureTitle = "Could not open command"
): Promise<void> {
  try {
    await launchCommand(options);
  } catch (err) {
    await showFailureToast(err, { title: failureTitle });
  }
}
