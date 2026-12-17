/**
 * When this extension last changed something the Homebrew widget counts.
 *
 * The widget shows its saved summary again for a few minutes instead of running
 * brew. Each command runs in its own process, so each change leaves a timestamp
 * here, and a summary read before it is not shown again.
 *
 * Kept apart from the dirty flag in `outdated-dirty.ts`: that one makes Show
 * Upgrades withhold its cached list, which a service start must not do.
 */

import { Cache } from "@raycast/api";
import { actionsLogger } from "../logger";

const CHANGED_AT_KEY = "changed-at";

// Commands run in separate processes, so a new instance is made for each call
// rather than rely on one noticing what another process wrote.
const changesCache = () => new Cache({ namespace: "homebrew-widget-changes" });

/** Homebrew changed, so the widget's saved counts may be wrong. Never throws. */
export function markHomebrewChanged(): void {
  try {
    changesCache().set(CHANGED_AT_KEY, String(Date.now()));
  } catch (err) {
    actionsLogger.error("Could not mark the Homebrew widget as out of date", { error: `${err}` });
  }
}

/** When this extension last changed Homebrew, if it has. */
export function homebrewChangedAt(): number | undefined {
  const value = Number(changesCache().get(CHANGED_AT_KEY));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/**
 * Run a brew command that changes packages or services, marking the change
 * before and after. Before, so a card opened during a long run reads again;
 * after, also on failure or cancellation, since brew may have done part of it.
 */
export async function changingHomebrew<T>(run: () => Promise<T>): Promise<T> {
  markHomebrewChanged();
  try {
    return await run();
  } finally {
    markHomebrewChanged();
  }
}
