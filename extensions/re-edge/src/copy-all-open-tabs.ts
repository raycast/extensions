import { Clipboard, getPreferenceValues, showHUD, showToast, Toast } from "@raycast/api";
import { getOpenTabs } from "./actions";
import { DEFAULT_ERROR_TITLE } from "./constants";
import { getApplicationName } from "./utils/appUtils";
import { geNotInstalledMessage } from "./utils/messageUtils";

interface CommandPreferences {
  copyFormat?: "markdown" | "urls";
}

export default async function Command() {
  const { copyFormat = "markdown" } = getPreferenceValues<CommandPreferences>();
  const toast = await showToast(Toast.Style.Animated, "Collecting open Edge tabs...");
  try {
    const tabs = await getOpenTabs();
    if (tabs.length === 0) {
      await toast.hide();
      await showHUD("No open Edge tabs found");
      return;
    }

    const lines =
      copyFormat === "urls"
        ? tabs.map((t) => t.url || t.title).filter(Boolean)
        : tabs.map((t) => `- ${t.markdownLink()}`);

    await Clipboard.copy(lines.join("\n"));
    await toast.hide();
    await showHUD(
      `Copied ${lines.length} open ${lines.length === 1 ? "tab" : "tabs"} (${copyFormat === "urls" ? "URLs" : "Markdown"})`,
    );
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
