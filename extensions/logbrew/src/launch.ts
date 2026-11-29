import { LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

async function openSearchIssues(): Promise<void> {
  try {
    await launchCommand({ name: "search-issues", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, {
      message: "Turn on Search Issues in Raycast Settings, then retry.",
      title: "Can't Open Search Issues",
    });
  }
}

export { openSearchIssues };
