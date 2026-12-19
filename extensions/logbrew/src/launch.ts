import { LaunchType, launchCommand, showHUD } from "@raycast/api";

async function openSearchIssues(): Promise<void> {
  try {
    await launchCommand({ name: "search-issues", type: LaunchType.UserInitiated });
  } catch {
    await showHUD("Search Issues is off. Turn it on in Raycast Settings.");
  }
}

export { openSearchIssues };
