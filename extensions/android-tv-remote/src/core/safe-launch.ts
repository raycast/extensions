import { environment, launchCommand, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

/**
 * Safely launches an intra-extension Raycast command, surfacing a standard failure toast
 * (or HUD in menu-bar background mode where the Toast API is unavailable)
 * if the target command is disabled in Raycast Preferences or fails to start.
 */
export async function safeLaunchCommand(
  options: Parameters<typeof launchCommand>[0],
  failureTitle = "Could not open command"
): Promise<void> {
  try {
    await launchCommand(options);
  } catch (err) {
    if (environment.commandMode === "menu-bar") {
      const detail = err instanceof Error ? err.message : String(err);
      await showHUD(detail ? `${failureTitle}: ${detail}` : failureTitle);
      return;
    }
    await showFailureToast(err, { title: failureTitle });
  }
}
