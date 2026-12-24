import { Clipboard, closeMainWindow, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getTabsForCopy, type CopyTab } from "../actions";

type Scope = "active" | "window";
type Format = "url" | "link";

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function content(tabs: CopyTab[], scope: Scope, format: Format): Clipboard.Content {
  if (format === "url") return { text: tabs.map((t) => t.url).join("\n") };

  const links = tabs.map(({ title, url }) => {
    const label = title.replace(/[\r\n]+/g, " ").trim() || url;
    const text = label.replace(/[\\[\]]/g, "\\$&");
    const href = url.replaceAll("(", "%28").replaceAll(")", "%29").replaceAll(" ", "%20");
    return {
      text: `[${text}](${href})`,
      html: `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`,
    };
  });
  if (scope === "active") return links[0];
  return {
    text: links.map((link) => `- ${link.text}`).join("\n"),
    html: `<ul>${links.map((link) => `<li>${link.html}</li>`).join("")}</ul>`,
  };
}

export async function copyTabs(scope: Scope, format: Format) {
  try {
    await closeMainWindow();
    const tabs = await getTabsForCopy(scope);
    if (!tabs.length) {
      await showHUD(scope === "active" ? "No active tab URL to copy" : "No tab URLs to copy");
      return;
    }
    await Clipboard.copy(content(tabs, scope, format));
    const count = tabs.length;
    const item = format === "url" ? "URL" : "link";
    await showHUD(`Copied ${count} ${item}${count === 1 ? "" : "s"} to clipboard`);
  } catch (error) {
    await showFailureToast(error, { title: "Failed to copy Chrome tabs" });
  }
}
