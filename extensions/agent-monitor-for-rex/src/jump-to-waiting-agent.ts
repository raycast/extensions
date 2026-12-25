import { launchCommand, LaunchType, showHUD } from "@raycast/api";
import { jumpToWaiting } from "./jump";

export default async function JumpToWaitingAgent() {
  try {
    const result = await jumpToWaiting();
    switch (result.status) {
      case "list":
        await launchCommand({ name: "list-agents", type: LaunchType.UserInitiated, context: result.context });
        return;
      case "none":
        await showHUD("No agents reported waiting");
        return;
      case "resolved":
        await showHUD("The agent is no longer waiting");
        return;
    }
  } catch (error) {
    await showHUD(error instanceof Error ? error.message : "Unable to reach Rex");
  }
}
