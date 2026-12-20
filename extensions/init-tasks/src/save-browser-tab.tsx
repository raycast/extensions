import { BrowserExtension, environment, getFrontmostApplication, showHUD, showToast, Toast } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { request } from "./api";

type Tab = { url: string; title?: string };

const SAFARI = ["com.apple.Safari", "com.apple.SafariTechnologyPreview"];
const CHROMIUM = [
  "com.google.Chrome",
  "com.google.Chrome.beta",
  "company.thebrowser.Browser",
  "com.brave.Browser",
  "com.microsoft.edgemac",
  "com.vivaldi.Vivaldi",
  "com.operasoftware.Opera",
  "org.chromium.Chromium",
];

export default async function Command() {
  const tab = await currentTab();
  if (!tab || !/^https?:\/\//i.test(tab.url)) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No web page found",
      message: "Open a page in Safari, Chrome, Arc, Brave or Edge, or install the Raycast browser extension",
    });
    return;
  }
  try {
    const title = tab.title?.trim().slice(0, 200);
    await request("POST", "/inbox", { body: { kind: "url", url: tab.url, ...(title ? { title } : {}) } });
    await showHUD("Page saved to the inbox");
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Couldn't save the page",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

/** The page in front: from the browser in front, or from Raycast's browser extension. */
async function currentTab(): Promise<Tab | undefined> {
  const front = await getFrontmostApplication().catch(() => undefined);
  const id = front?.bundleId ?? "";
  const name = front?.name ?? "";
  try {
    if (SAFARI.includes(id)) {
      return parse(
        await runAppleScript(
          `tell application "${name}" to return (URL of front document) & "\n" & (name of front document)`,
        ),
      );
    }
    if (CHROMIUM.includes(id)) {
      return parse(
        await runAppleScript(
          `tell application "${name}" to return (URL of active tab of front window) & "\n" & (title of active tab of front window)`,
        ),
      );
    }
  } catch {
    // Not allowed to read the browser, or it has no window: try the browser extension.
  }
  if (environment.canAccess(BrowserExtension)) {
    const tabs = await BrowserExtension.getTabs().catch(() => []);
    const active = tabs.find((t) => t.active) ?? tabs[0];
    if (active) return { url: active.url, title: active.title };
  }
  return undefined;
}

function parse(output: string): Tab | undefined {
  const [url, ...rest] = output.split("\n");
  return url?.trim() ? { url: url.trim(), title: rest.join(" ").trim() || undefined } : undefined;
}
