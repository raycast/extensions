import { LaunchProps, LaunchType, launchCommand, updateCommandMetadata } from "@raycast/api";
import { getStatus } from "./lib/session";
import { statusSubtitle } from "./lib/labels";

export default async function Command(props: LaunchProps<{ launchContext?: { refreshMenuBar?: boolean } }>) {
  try {
    const status = await getStatus();
    await updateCommandMetadata({ subtitle: statusSubtitle(status, Date.now()) });
  } catch (error) {
    console.log("Failed to get status", error);
    await updateCommandMetadata({ subtitle: "✖ Disabled" });
  }
  // Asked by the menu bar after Enable or Disable. Clicking a menu item closes the menu and Raycast unloads the menu
  // bar command, so relaunch it in the background to redraw the icon now instead of at the next 1-minute check.
  if (props.launchContext?.refreshMenuBar) {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await launchCommand({ name: "statusmenu", type: LaunchType.Background }).catch(() => undefined);
  }
}
