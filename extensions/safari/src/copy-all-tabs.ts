import { Clipboard, closeMainWindow, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getAllTabs } from "./safari";
import { LocalTab } from "./types";
import { plural } from "./utils";

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const markdownText = (text: string) => text.replace(/[\\[\]]/g, "\\$&");

const markdownUrl = (url: string) => url.replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/ /g, "%20");

export const urlList = (tabs: LocalTab[]): Clipboard.Content => ({ text: tabs.map((tab) => tab.url).join("\n") });

export const linkList = (tabs: LocalTab[]): Clipboard.Content => ({
  text: tabs.map((tab) => `- [${markdownText(tab.title || tab.url)}](${markdownUrl(tab.url)})`).join("\n"),
  html: `<ul>${tabs.map((tab) => `<li><a href="${escapeHtml(tab.url)}">${escapeHtml(tab.title || tab.url)}</a></li>`).join("")}</ul>`,
});

export async function copyAllTabs(content: (tabs: LocalTab[]) => Clipboard.Content) {
  try {
    await closeMainWindow();

    const tabs = (await getAllTabs()).filter((tab) => tab.window_id === 1 && tab.url && tab.url !== "missing value");

    if (tabs.length === 0) {
      await showToast({ style: Toast.Style.Failure, title: "No tabs with a URL to copy" });
      return;
    }

    await Clipboard.copy(content(tabs));

    await showToast({
      style: Toast.Style.Success,
      title: `Copied ${plural(tabs.length, "tab")} to clipboard`,
    });
  } catch (error) {
    await showFailureToast(error, { title: "Failed copying tabs to clipboard" });
  }
}
