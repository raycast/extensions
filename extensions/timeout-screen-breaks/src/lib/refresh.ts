import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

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
