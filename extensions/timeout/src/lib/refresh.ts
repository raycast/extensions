import { launchCommand, LaunchType } from "@raycast/api";

/**
 * Runs the scheduler right away so it picks up changes; it refreshes the menu bar afterwards.
 */
export function refreshInBackground(): Promise<void> {
  return launchCommand({ name: "scheduler", type: LaunchType.Background }).catch(() => undefined);
}
