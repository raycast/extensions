import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

// launchCommand rejects when the user has disabled Show Outdated Tools.
export async function openOutdatedTools(upgrade?: string) {
  try {
    await launchCommand({
      name: "show-outdated",
      type: LaunchType.UserInitiated,
      context: upgrade ? { upgrade } : undefined,
    });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Show Outdated Tools" });
  }
}
