import { showHUD, showToast, Toast } from "@raycast/api";
import { closeDuplicateTabs } from "./actions";
import { DEFAULT_ERROR_TITLE } from "./constants";
import { getApplicationName } from "./utils/appUtils";
import { geNotInstalledMessage } from "./utils/messageUtils";

export default async function Command() {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Checking for duplicate Edge tabs..." });
  try {
    const res = await closeDuplicateTabs();
    await toast.hide();
    if (res.closedCount === 0) {
      await showHUD("No duplicate Edge tabs found");
    } else {
      await showHUD(`Closed ${res.closedCount} duplicate ${res.closedCount === 1 ? "tab" : "tabs"}`);
    }
  } catch (error: unknown) {
    toast.style = Toast.Style.Failure;
    toast.title = DEFAULT_ERROR_TITLE;
    toast.message =
      error instanceof Error && error.message === geNotInstalledMessage()
        ? `${getApplicationName()} browser is not installed`
        : error instanceof Error
          ? error.message
          : String(error);
  }
}
