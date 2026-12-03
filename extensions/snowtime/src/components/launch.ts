import { launchCommand, LaunchType } from "@raycast/api";
import { showApiFailure } from "./failure-toast";

// Opens another of the extension's commands. Raycast refuses when the user has disabled it,
// so the refusal shows as a failure instead of the action doing nothing.
export async function openCommand(name: string, title: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showApiFailure(error, { title: `Couldn't open ${title}` });
  }
}
