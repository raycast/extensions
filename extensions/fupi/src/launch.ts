import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

/** Opens another Fupi command, with a toast if Raycast cannot (say, the
 * command is turned off in Raycast Settings). */
export async function openCommand(name: string, title: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (e) {
    await showFailureToast(e, { title: `Could not open ${title}` });
  }
}
