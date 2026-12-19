import { LaunchProps, showHUD } from "@raycast/api";
import { disable } from "./lib/session";
import { showCommandFailure } from "./lib/feedback";
import type { WidgetLaunchContext } from "./lib/launch-context";

export default async function main({ launchContext }: LaunchProps<{ launchContext: WidgetLaunchContext }>) {
  const suppressHUD = launchContext?.suppressHUD === true;
  try {
    await disable();
    if (!suppressHUD) {
      await showHUD("Doorstopper is now disabled");
    }
  } catch (error) {
    await showCommandFailure(error, "Failed to disable Doorstopper");
  }
}
