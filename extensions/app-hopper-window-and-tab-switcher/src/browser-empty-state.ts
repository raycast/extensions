import type { BrowserConfig, BrowserWindow } from "./browsers/types";

const zenSpaceHint = "To search other Spaces, show Zen’s sidebar (⌥⌘S in Compact Mode), then refresh App Hopper (⌘R).";

function missingSpaceNames(browser: BrowserConfig, window: BrowserWindow | undefined) {
  return browser.id === "zen" && window && !window.tabs.some((tab) => tab.workspace);
}

function unavailableTabsState(browser: BrowserConfig) {
  if (browser.engine === "search")
    return {
      title: "Tab List Unavailable",
      description: "Allow Raycast to read Search in System Settings → Privacy & Security → Automation.",
    };
  const description = browser.id === "zen" ? zenSpaceHint : "Show the browser's tab bar, then refresh this list.";
  return { title: "Tab List Unavailable", description };
}

export function tabsEmptyState(browser: BrowserConfig, window: BrowserWindow | null, error: string) {
  if (error) return { title: "Failed to Load Tabs", description: error };
  if (window?.noPublicTabs)
    return { title: "No Public Tabs", description: "Choose Focus Window to switch to this Search window." };
  if (window?.tabListUnavailable) return unavailableTabsState(browser);
  if (window === null) return { title: "Window Closed", description: "This browser window is no longer open." };
  if (missingSpaceNames(browser, window)) return { title: "No Tabs", description: zenSpaceHint };
  return { title: "No Tabs", description: "No tabs match your search in this window." };
}

export function browserEmptyState(
  browser: BrowserConfig,
  singleWindow: BrowserWindow | undefined,
  hasQuery: boolean,
  error: string,
) {
  if (error) return { title: "Failed to Load Browser Windows", description: error };
  if (singleWindow?.tabListUnavailable) return unavailableTabsState(browser);
  if (hasQuery && missingSpaceNames(browser, singleWindow)) return { title: "No Results", description: zenSpaceHint };
  if (hasQuery) return { title: "No Results", description: "No windows or tabs match your search." };
  if (singleWindow) return { title: "No Tabs", description: "No tabs found in this window." };
  return { title: "No Browser Windows", description: "No open browser windows found." };
}
