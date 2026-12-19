import { Clipboard, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getActiveTabInfo } from "./actions";
import { getApplicationName } from "./utils/appUtils";
import { geNotInstalledMessage } from "./utils/messageUtils";

export default async function Command() {
  const toast = await showToast(Toast.Style.Animated, "Fetching active tab...");
  try {
    const info = await getActiveTabInfo();
    const safeTitle = info.title.replace(/\[/g, "\\[").replace(/\]/g, "\\]");
    const markdown = `[${safeTitle}](${info.url})`;
    await Clipboard.copy(markdown);
    await toast.hide();
    await showHUD(`Copied Markdown: ${info.title}`);
  } catch (error: unknown) {
    await toast.hide();
    if (error instanceof Error && error.message === geNotInstalledMessage()) {
      await showFailureToast(new Error(`${getApplicationName()} browser is not installed`), {
        title: "Couldn't copy active tab",
      });
    } else {
      await showFailureToast(error, { title: "Couldn't copy active tab" });
    }
  }
}
