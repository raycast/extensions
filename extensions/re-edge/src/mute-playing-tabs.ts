import { showHUD, showToast, Toast } from "@raycast/api";
import { muteAllPlayingTabs } from "./actions";
import { DEFAULT_ERROR_TITLE } from "./constants";
import { getApplicationName } from "./utils/appUtils";
import { geNotInstalledMessage } from "./utils/messageUtils";

export default async function Command() {
  try {
    const res = await muteAllPlayingTabs();
    if (res.mutedCount === 0) {
      await showHUD("No Edge tabs playing audio");
    } else if (res.mutedCount === 1) {
      await showHUD(`Muted: ${res.titles[0] || "1 Edge tab"}`);
    } else {
      await showHUD(`Muted ${res.mutedCount} playing Edge tabs`);
    }
  } catch (error: unknown) {
    await showToast({
      style: Toast.Style.Failure,
      title: DEFAULT_ERROR_TITLE,
      message:
        error instanceof Error && error.message === geNotInstalledMessage()
          ? `${getApplicationName()} browser is not installed`
          : error instanceof Error
            ? error.message
            : String(error),
    });
  }
}
