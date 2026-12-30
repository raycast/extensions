import { Cache, launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { Snapshot } from "./scheduler";
import { hasOverdueBreak } from "./status";

/**
 * Runs the scheduler right away so it picks up changes; it refreshes the menu bar afterwards.
 * Failures are ignored on purpose: the scheduler runs every minute anyway.
 */
export function refreshInBackground(): Promise<void> {
  return launchCommand({ name: "scheduler", type: LaunchType.Background }).catch((error) =>
    console.error("Could not run the scheduler", error),
  );
}

/** Opens one of the extension's commands, reporting a failure (e.g. a disabled command) to the user. */
export async function openCommand(name: "manage-timeouts" | "create-timeout") {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open command" });
  }
}

const cache = new Cache();
const NUDGE_INTERVAL_MS = 60_000;

/**
 * Runs the scheduler when a view notices an overdue break, at most once a minute across all commands and widgets,
 * so a late background run can't leave a break hanging at 0:00.
 */
export function nudgeSchedulerIfOverdue(snapshot: Snapshot | undefined, now = Date.now()) {
  if (!snapshot || !hasOverdueBreak(snapshot.timeouts, snapshot.state, now)) return;
  const lastNudgeAt = Number(cache.get("lastNudgeAt") ?? 0);
  if (now - lastNudgeAt < NUDGE_INTERVAL_MS) return;
  cache.set("lastNudgeAt", String(now));
  refreshInBackground();
}
