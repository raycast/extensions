import { showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getActiveBrowserTab } from "./lib/browser";
import { sendToLens } from "./lib/lens";

export default async function Command() {
  try {
    const tab = await getActiveBrowserTab();

    if (!tab.url) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No active tab URL",
        message: `Could not read a URL from ${tab.browserName || "the frontmost browser"}.`,
      });
      return;
    }

    await sendToLens(tab.url, tab.title);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const unsupportedMatch = message.match(/UNSUPPORTED_BROWSER:(.+)/);

    if (unsupportedMatch) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Unsupported frontmost browser",
        message: `${unsupportedMatch[1].trim()} isn't supported yet. Install Raycast Browser Extension or use Send Selected Link.`,
      });
      return;
    }

    await showFailureToast(error, { title: "Could not read active tab" });
  }
}
