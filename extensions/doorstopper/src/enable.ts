import { LaunchProps, showHUD } from "@raycast/api";
import { enable } from "./lib/session";
import { turnOnMessage } from "./lib/labels";
import { showCommandFailure } from "./lib/feedback";
import type { WidgetLaunchContext } from "./lib/launch-context";

export default async function main({ launchContext }: LaunchProps<{ launchContext: WidgetLaunchContext }>) {
  const suppressHUD = launchContext?.suppressHUD === true;
  try {
    await enable(null);
    if (!suppressHUD) {
      await showHUD(turnOnMessage(null));
    }
  } catch (error) {
    await showCommandFailure(error, "Failed to enable Doorstopper");
  }
}
