import { closeMainWindow, open, popToRoot, showHUD } from "@raycast/api";
import { createNewPrivateTab, isAccessibilityPermissionError, openUrlInPrivateTab } from "./browser";
import { PRIVACY_ACCESSIBILITY_URL } from "./constants";
import { getDomain } from "./utils";

function getCompactErrorMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message.trim() : String(error ?? "").trim();
  return message || fallback;
}

/**
 * Start a blank new Private (Incognito) Tab in Search Browser from a view command,
 * with consistent window closing, HUD error visibility, and Accessibility permission guidance.
 */
export async function startNewPrivateTabWithFeedback(): Promise<void> {
  try {
    await closeMainWindow();
    await createNewPrivateTab();
    await popToRoot();
    await showHUD("Opened New Private Tab in Search Browser");
  } catch (error) {
    await popToRoot().catch(() => undefined);
    if (isAccessibilityPermissionError(error)) {
      await showHUD("Grant Raycast Accessibility permission to open private tabs");
      await open(PRIVACY_ACCESSIBILITY_URL);
      return;
    }
    await showHUD(`Failed to open private tab: ${getCompactErrorMessage(error, "Unexpected error")}`);
  }
}

/**
 * Open a URL or search destination in a new Private (Incognito) Tab in Search Browser from a view command,
 * with consistent window closing, HUD error visibility, and Accessibility permission guidance.
 */
export async function openUrlInPrivateTabWithFeedback(
  url: string,
  options: { isSearch?: boolean; engineName?: string } = {}
): Promise<void> {
  try {
    await closeMainWindow();
    await openUrlInPrivateTab(url);
    await popToRoot();
    await showHUD(
      options.isSearch && options.engineName
        ? `Searching ${options.engineName} in Private Tab`
        : `Opened ${getDomain(url)} in Private Tab`
    );
  } catch (error) {
    await popToRoot().catch(() => undefined);
    if (isAccessibilityPermissionError(error)) {
      await showHUD("Grant Raycast Accessibility permission to open private tabs");
      await open(PRIVACY_ACCESSIBILITY_URL);
      return;
    }
    await showHUD(`Failed to open in private tab: ${getCompactErrorMessage(error, "Unexpected error")}`);
  }
}
