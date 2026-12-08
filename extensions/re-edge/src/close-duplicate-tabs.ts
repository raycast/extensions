import { showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { closeDuplicateTabs } from "./actions";
import { getApplicationName } from "./utils/appUtils";
import { geNotInstalledMessage } from "./utils/messageUtils";

export default async function Command() {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Checking for duplicate Edge tabs..." });
  try {
    const res = await closeDuplicateTabs();
    await toast.hide();
    if (res.closedCount === 0) {
      await showHUD("No confirmed duplicate Edge tabs found");
    } else {
      await showHUD(`Closed ${res.closedCount} duplicate ${res.closedCount === 1 ? "tab" : "tabs"}`);
    }
  } catch (error: unknown) {
    await toast.hide();
    if (error instanceof Error && error.message === geNotInstalledMessage()) {
      await showFailureToast(new Error(`${getApplicationName()} browser is not installed`), {
        title: "Couldn't close duplicate tabs",
      });
    } else {
      await showFailureToast(error, { title: "Couldn't close duplicate tabs" });
    }
  }
}
