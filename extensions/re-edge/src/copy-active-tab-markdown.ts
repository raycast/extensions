import { Clipboard, showHUD, showToast, Toast } from "@raycast/api";
import { getActiveTabInfo } from "./actions";
import { DEFAULT_ERROR_TITLE } from "./constants";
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
    toast.style = Toast.Style.Failure;
    toast.title = DEFAULT_ERROR_TITLE;
    if (error instanceof Error && error.message === geNotInstalledMessage()) {
      toast.message = `${getApplicationName()} browser is not installed`;
    } else {
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }
}
