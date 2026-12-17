/**
 * The Homebrew widget's saved summary, kept in its own Cache namespace.
 */

import { Cache, launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { parseSavedSummary, type SavedBrewWidgetSummary } from "./widget-summary";

const cache = new Cache({ namespace: "homebrew-widget" });
const SAVED_SUMMARY_KEY = "summary";
const COMMAND_TITLES = { outdated: "Show Upgrades", "manage-services": "Manage Services" } as const;

export function loadSavedSummary(): SavedBrewWidgetSummary | undefined {
  return parseSavedSummary(cache.get(SAVED_SUMMARY_KEY));
}

export function saveSummary(saved: SavedBrewWidgetSummary): void {
  cache.set(SAVED_SUMMARY_KEY, JSON.stringify(saved));
}

/**
 * Open a command from the card. The user is about to look at the live state, so
 * the next card reads Homebrew again. The counts stay saved, because the last
 * services count is still needed if that read fails. Nothing changes when the
 * command does not open, for example because it is disabled.
 */
export async function openCommandFromWidget(name: keyof typeof COMMAND_TITLES): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: `Couldn't open ${COMMAND_TITLES[name]}` });
    return;
  }
  const saved = loadSavedSummary();
  if (saved) saveSummary({ ...saved, reusable: false });
}
