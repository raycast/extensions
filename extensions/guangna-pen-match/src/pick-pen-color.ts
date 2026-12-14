import { closeMainWindow, LaunchType, open, showToast, Toast } from "@raycast/api";
import { crossLaunchCommand } from "raycast-cross-extension";

/**
 * Opens the Color Picker extension's screen picker. When a color is picked, Color Picker
 * launches our "find-pen" command with `{ hex, formattedColor }` in its launch context.
 */
export default async function Command() {
  try {
    await closeMainWindow();
    await crossLaunchCommand(
      {
        name: "pick-color",
        type: LaunchType.UserInitiated,
        extensionName: "color-picker",
        ownerOrAuthorName: "thomas",
        context: { copyToClipboard: false },
      },
      { name: "find-pen", type: LaunchType.UserInitiated },
    );
  } catch (error) {
    console.error(error);
    await showToast({
      style: Toast.Style.Failure,
      title: "Color Picker extension is needed",
      message: "Install “Color Picker” by Thomas from the Raycast Store, then try again.",
      primaryAction: {
        title: "Open in Store",
        onAction: () => open("raycast://extensions/thomas/color-picker"),
      },
    });
    await open("raycast://extensions/thomas/color-picker");
  }
}
