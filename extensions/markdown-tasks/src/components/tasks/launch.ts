import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

/** Launches another command of this extension; a disabled or missing command shows a failure toast. */
export async function launchSafely(options: Parameters<typeof launchCommand>[0]): Promise<void> {
  try {
    await launchCommand(options);
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't open command" });
  }
}

export const launchByName = (name: string) => launchSafely({ name, type: LaunchType.UserInitiated });

/** Asks the menu bar to reload, so a change made in a list shows there now. Quiet when it isn't enabled. */
export async function refreshMenuBar(): Promise<void> {
  try {
    await launchCommand({ name: "tasksMenuBar", type: LaunchType.Background });
  } catch {
    // The menu bar command is disabled or not yet activated.
  }
}
