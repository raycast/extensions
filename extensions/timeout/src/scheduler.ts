import { launchCommand, LaunchType } from "@raycast/api";
import { runSchedulerTick } from "./lib/scheduler";

/**
 * Background command that Raycast runs every minute. It starts the fullscreen break screen whenever a
 * timeout is due and processes what the user did on it (completed, snoozed, skipped).
 */
export default async function Scheduler() {
  try {
    await runSchedulerTick();
  } finally {
    // Raycast only re-renders a menu bar command when it is launched, and its own background refresh is loosely
    // scheduled by macOS. Refresh it after every scheduler run so the countdown in the menu bar stays current.
    // Fails silently when the menu bar command is disabled.
    await launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(() => undefined);
  }
}
