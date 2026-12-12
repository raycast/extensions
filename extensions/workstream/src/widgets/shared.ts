import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export async function openWidgetCommand(
  name: "resume-workstream" | "list-workstreams",
  context?: { stream: string },
) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, {
      title: "Could Not Open Workstream Command",
    });
  }
}
