import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { ScheduleContext } from "./launch-context";

/**
 * Open another command of this extension. The user can turn a command off in
 * Raycast, and then launchCommand throws. A toast tells the user.
 */
export async function openCommand(name: string, label: string, context?: ScheduleContext): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, ...(context ? { context } : {}) });
  } catch (error) {
    await showFailureToast(error, { title: `Could not open ${label}` });
  }
}
