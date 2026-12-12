import type { BrowserConfig } from "./types";
import { hasExpiredSearchTabs, observeSearchSession, searchSessionSnapshot } from "./search-session";

const search: BrowserConfig = { id: "search", appName: "Search", engine: "search" };

export const browsers: BrowserConfig[] = [
  {
    id: "chrome",
    appName: "Google Chrome",
    engine: "chromium",
  },
  {
    id: "edge",
    appName: "Microsoft Edge",
    engine: "chromium",
  },
  {
    id: "brave",
    appName: "Brave Browser",
    engine: "chromium",
  },
  {
    id: "vivaldi",
    appName: "Vivaldi",
    engine: "chromium",
  },
  { id: "opera", appName: "Opera", engine: "chromium" },
  { id: "firefox", appName: "Firefox", engine: "firefox" },
  { id: "zen", appName: "Zen", engine: "firefox" },
  { id: "safari", appName: "Safari", engine: "webkit" },
  search,
  { id: "orion", appName: "Orion", engine: "webkit" },
];

export function getBrowserByAppName(appName: string, appPath?: string): BrowserConfig | undefined {
  const browser = browsers.find((browser) => browser.appName === appName);
  return browser && appPath ? { ...browser, appPath } : browser;
}

export function getBrowserById(id: string): BrowserConfig | undefined {
  return browsers.find((browser) => browser.id === id);
}

/** These adapters issue process-local targets, which cannot be restored from disk. */
export const tabSessions = [
  { browser: search, expired: hasExpiredSearchTabs, snapshot: searchSessionSnapshot, subscribe: observeSearchSession },
];
