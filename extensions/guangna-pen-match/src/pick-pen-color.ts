import { closeMainWindow, LaunchType, open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { crossLaunchCommand } from "raycast-cross-extension";
import { isLaunchTimeout } from "./launch";

const COLOR_PICKER_STORE_URL = "raycast://extensions/thomas/color-picker";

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
    if (isLaunchTimeout(error)) return;
    await showFailureToast(error, {
      title: "Color Picker extension is needed",
      message: "Install “Color Picker” by Thomas from the Raycast Store, then try again.",
      primaryAction: {
        title: "Open in Store",
        onAction: () => open(COLOR_PICKER_STORE_URL),
      },
    });
    await open(COLOR_PICKER_STORE_URL);
  }
}
