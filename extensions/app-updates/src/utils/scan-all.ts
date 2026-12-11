import { LaunchType, launchCommand } from "@raycast/api";
import { scanCaskUpdates } from "./cask-scanner";
import { scanMasUpdates } from "./mas-scanner";
import { mergeScan } from "./sources";
import { scanSparkleUpdates } from "./sparkle-scanner";
import type { StoredUpdates } from "./types";
import { getStoredSync, storeScannedUpdates, storeUpdates } from "./update-store";

/**
 * A full scan, as the menu bar, Check Updates and the widget all run it: Homebrew Cask and the
 * Mac App Store together, then the Sparkle feeds, sorted by name, saved for every command to
 * share. A source that could not be asked keeps its stored rows. A scan no Sparkle feed answered
 * (offline) is not stamped as a check, so the widget asks again the next time it is shown; a
 * failing brew or mas alone does not hold the stamp back, or a broken mas would rescan forever.
 * `onStatus` hears which step is running.
 */
export async function scanAndStoreUpdates(onStatus?: (status: string) => void): Promise<StoredUpdates> {
  onStatus?.("Checking Homebrew Cask & Mac App Store...");
  const [cask, mas] = await Promise.all([scanCaskUpdates(), scanMasUpdates()]);

  onStatus?.("Checking Sparkle feeds...");
  const sparkle = await scanSparkleUpdates((current, total) => {
    onStatus?.(`Checking Sparkle feeds... (${current}/${total})`);
  });

  const before = getStoredSync();
  const updates = mergeScan({ cask, mas, sparkle }, before.updates);
  if (sparkle !== null) return storeScannedUpdates(updates);
  await storeUpdates(updates);
  return { updates, checkedAt: before.checkedAt };
}

/** Has the menu bar show the stored list again; it fails when the menu bar is not enabled, which is fine. */
export async function refreshMenuBar() {
  try {
    await launchCommand({ name: "menu-bar", type: LaunchType.Background });
  } catch {
    // Re-launch fails if the menu bar command is not enabled — safe to ignore.
  }
}
