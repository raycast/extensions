import { launchCommand, LaunchType } from "@raycast/api";
import { runSchedulerTick } from "./lib/scheduler";

/**
 * Background command that Raycast runs every minute. It starts the fullscreen break screen whenever a
 * timeout is due and processes what the user did on it (completed, snoozed, skipped).
 */
export default async function Scheduler() {
  try {
    await runSchedulerTick();
  } catch (error) {
    // Runs every minute in the background, so a toast or HUD here would interrupt the user repeatedly.
    // The next run retries; the error is visible in the developer console.
    console.error("Timeout scheduler run failed", error);
  }

  // Raycast only re-renders a menu bar command when it is launched, and its own background refresh is loosely
  // scheduled by macOS. Refresh it after every scheduler run so the countdown in the menu bar stays current.
  try {
    await launchCommand({ name: "menu-bar", type: LaunchType.Background });
  } catch {
    // The menu bar command is disabled; nothing to refresh.
  }
}
