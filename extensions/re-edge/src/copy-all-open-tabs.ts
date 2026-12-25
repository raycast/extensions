import { Clipboard, getPreferenceValues, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getOpenTabs } from "./actions";
import { getApplicationName } from "./utils/appUtils";
import { geNotInstalledMessage } from "./utils/messageUtils";

export default async function Command() {
  const { copyFormat = "markdown" } = getPreferenceValues<Preferences.CopyAllOpenTabs>();
  const toast = await showToast(Toast.Style.Animated, "Collecting open Edge tabs...");
  try {
    const tabs = await getOpenTabs();
    if (tabs.length === 0) {
      await toast.hide();
      await showHUD("No open Edge tabs found");
      return;
    }

    if (copyFormat === "urls") {
      const urls = tabs.map((t) => t.url).filter(Boolean);
      const missingCount = tabs.length - urls.length;
      await toast.hide();
      if (urls.length === 0) {
        await showFailureToast(new Error("None of the open tabs had a readable URL."), {
          title: "No tab URLs available to copy",
        });
        return;
      }
      await Clipboard.copy(urls.join("\n"));
      await showHUD(
        missingCount > 0
          ? `Copied ${urls.length} ${urls.length === 1 ? "URL" : "URLs"} (${missingCount} without URL skipped)`
          : `Copied ${urls.length} ${urls.length === 1 ? "URL" : "URLs"}`,
      );
      return;
    }

    const lines = tabs.map((t) => `- ${t.markdownLink()}`);
    await Clipboard.copy(lines.join("\n"));
    await toast.hide();
    await showHUD(`Copied ${lines.length} open ${lines.length === 1 ? "tab" : "tabs"} (Markdown)`);
  } catch (error: unknown) {
    await toast.hide();
    if (error instanceof Error && error.message === geNotInstalledMessage()) {
      await showFailureToast(new Error(`${getApplicationName()} browser is not installed`), {
        title: "Couldn't copy open tabs",
      });
    } else {
      await showFailureToast(error, { title: "Couldn't copy open tabs" });
    }
  }
}
