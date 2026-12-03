import { LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

/** Opens another of this extension's commands; a disabled one says so instead of failing silently. */
export async function openCommand(name: string, title: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (err) {
    await showFailureToast(err, {
      title: `Couldn't open ${title}`,
      message: "Turn it back on in Raycast's extension settings.",
    });
  }
}
