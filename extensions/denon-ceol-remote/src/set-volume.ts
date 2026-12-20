import { hasHost } from "./lib/setup";
import { refreshMenu } from "./lib/menu-refresh";
import {
  openExtensionPreferences,
  LaunchProps,
  showToast,
  Toast,
} from "@raycast/api";
import { sendCommand } from "./lib/denon";
import { formatSetVolumeCommand, parseSetVolumeInput } from "./lib/format";
import { getControlPreferences } from "./lib/preferences";

interface Arguments {
  level: string;
}

export default async function Command(
  props: LaunchProps<{ arguments: Arguments }>,
) {
  if (!hasHost()) return openExtensionPreferences();
  try {
    const preferences = await getControlPreferences();
    const level = parseSetVolumeInput(props.arguments.level);
    const command = formatSetVolumeCommand(level, preferences.maxSetVolume);
    await sendCommand(preferences, command);
    await refreshMenu();
    await showToast({
      style: Toast.Style.Success,
      title: `Volume ${level} sent`,
    });
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not set Denon volume",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
