import { Clipboard, closeMainWindow, getPreferenceValues, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getAllTabs } from "./safari";
import { plural } from "./utils";

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const { windows, format }: Preferences.CopyAllTabUrls = getPreferenceValues();

export default async function Command() {
  try {
    await closeMainWindow();

    const tabs = (await getAllTabs()).filter(
      (tab) => tab.url && tab.url !== "missing value" && (windows === "all" || tab.window_id === 1),
    );

    if (tabs.length === 0) {
      await showToast({ style: Toast.Style.Failure, title: "No tabs with a URL to copy" });
      return;
    }

    if (format === "markdown") {
      await Clipboard.copy({
        text: tabs.map((tab) => `- [${tab.title || tab.url}](${tab.url})`).join("\n"),
        html: `<ul>${tabs.map((tab) => `<li><a href="${escapeHtml(tab.url)}">${escapeHtml(tab.title || tab.url)}</a></li>`).join("")}</ul>`,
      });
    } else {
      await Clipboard.copy(tabs.map((tab) => tab.url).join("\n"));
    }

    await showToast({
      style: Toast.Style.Success,
      title: `Copied ${plural(tabs.length, "URL")} to clipboard`,
    });
  } catch (error) {
    await showFailureToast(error, { title: "Failed copying URLs to clipboard" });
  }
}
