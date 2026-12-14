/**
 * The Homebrew widget's saved summary, kept in its own Cache namespace.
 */

import { Cache, launchCommand, LaunchType } from "@raycast/api";
import { parseSavedSummary, type SavedBrewWidgetSummary } from "./widget-summary";

const cache = new Cache({ namespace: "homebrew-widget" });
const SAVED_SUMMARY_KEY = "summary";

export function loadSavedSummary(): SavedBrewWidgetSummary | undefined {
  return parseSavedSummary(cache.get(SAVED_SUMMARY_KEY));
}

export function saveSummary(saved: SavedBrewWidgetSummary): void {
  cache.set(SAVED_SUMMARY_KEY, JSON.stringify(saved));
}

/**
 * Open a command from the card. The command can change what is outdated or
 * which services run, so the saved summary is dropped first and the next card
 * reads Homebrew again.
 */
export async function openCommandFromWidget(name: "outdated" | "manage-services"): Promise<void> {
  cache.remove(SAVED_SUMMARY_KEY);
  await launchCommand({ name, type: LaunchType.UserInitiated });
}
