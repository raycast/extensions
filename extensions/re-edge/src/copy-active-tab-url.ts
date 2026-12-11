import { Clipboard, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getActiveTabUrl } from "./actions";
import { getApplicationName } from "./utils/appUtils";
import { geNotInstalledMessage } from "./utils/messageUtils";

export default async function CopyActiveTabUrl() {
  const toast = await showToast(Toast.Style.Animated, "Fetching URL...");
  try {
    const url = await getActiveTabUrl();
    await Clipboard.copy(url);
    await toast.hide();
    await showHUD(`Copied '${url}'`);
  } catch (error: unknown) {
    await toast.hide();
    if (error instanceof Error && error.message === geNotInstalledMessage()) {
      await showFailureToast(new Error(`${getApplicationName()} browser is not installed`), {
        title: "Couldn't copy active tab URL",
      });
    } else {
      await showFailureToast(error, { title: "Couldn't copy active tab URL" });
    }
  }
}
