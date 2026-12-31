import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

// A disabled or missing command rejects. Say so, as the commands do, instead of ignoring the click.
export async function launchFromWidget(name: string, context?: Record<string, unknown>) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't open the awork command" });
  }
}
