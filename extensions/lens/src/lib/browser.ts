import { BrowserExtension, environment } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";

export interface ActiveTab {
  browserName: string;
  url: string;
  title: string;
}

const DELIMITER = "|||LENS_TAB_DELIM|||";

const SAFARI_LIKE = new Set(["Safari", "Safari Technology Preview", "Orion"]);

const CHROMIUM_LIKE = new Set([
  "Google Chrome",
  "Arc",
  "Brave Browser",
  "Microsoft Edge",
  "Vivaldi",
  "Chromium",
  "Dia",
]);

async function getFrontmostAppName(): Promise<string> {
  const name = await runAppleScript(
    'tell application "System Events" to get name of first application process whose frontmost is true',
  );
  return name.trim();
}

export function buildBrowserScript(appName: string): string | null {
  if (SAFARI_LIKE.has(appName)) {
    return `
tell application "${appName}"
  if (count of windows) is 0 then return ""
  set tabUrl to URL of current tab of front window
  set tabTitle to name of current tab of front window
  return tabUrl & "${DELIMITER}" & tabTitle
end tell
`;
  }

  if (CHROMIUM_LIKE.has(appName)) {
    return `
tell application "${appName}"
  if (count of windows) is 0 then return ""
  set tabUrl to URL of active tab of front window
  set tabTitle to title of active tab of front window
  return tabUrl & "${DELIMITER}" & tabTitle
end tell
`;
  }

  return null;
}

export function parseAppleScriptTab(browserName: string, output: string): ActiveTab {
  const [url = "", title = ""] = output.split(DELIMITER);
  return {
    browserName,
    url: url.trim(),
    title: title.trim(),
  };
}

async function getTabViaBrowserExtension(browserName: string): Promise<ActiveTab | null> {
  if (!environment.canAccess(BrowserExtension)) {
    return null;
  }

  const tabs = await BrowserExtension.getTabs();
  const activeTabs = tabs.filter((tab) => tab.active && tab.url);
  // shortcut: Tab has no window/focus info, so multiple active tabs are ambiguous; revisit if Raycast exposes the focused window.
  if (activeTabs.length > 1) {
    throw new Error(
      `Multiple ${browserName} windows are open, so the focused window's tab can't be identified. Close the other windows and try again.`,
    );
  }
  const activeTab = activeTabs[0];
  if (!activeTab) {
    return null;
  }

  return {
    browserName,
    url: activeTab.url.trim(),
    title: activeTab.title?.trim() ?? "",
  };
}

/**
 * Reads the active tab URL and title from the frontmost supported macOS browser.
 * Uses AppleScript for Safari/Chromium/Orion and falls back to Raycast's Browser Extension
 * API for other browsers (such as Firefox) when available.
 */
export async function getActiveBrowserTab(): Promise<ActiveTab> {
  const browserName = await getFrontmostAppName();
  const script = buildBrowserScript(browserName);

  if (script) {
    const output = await runAppleScript(script);
    return parseAppleScriptTab(browserName, output);
  }

  // shortcut: Firefox is the only AppleScript-less browser we verify; widen this check as others (e.g. Zen) are confirmed.
  const extensionTab = browserName === "Firefox" ? await getTabViaBrowserExtension(browserName) : null;
  if (extensionTab) {
    return extensionTab;
  }

  throw new Error(`UNSUPPORTED_BROWSER:${browserName}`);
}
