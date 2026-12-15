import { Icon, type List } from "@raycast/api";
import { isSearchBridgeTab } from "../browsers/search-bridge";
import type { BrowserConfig, BrowserTab, BrowserWindow } from "../browsers/types";
import { getWindowAccessories } from "./window-presentation";

export function formatTabUrl(rawUrl: string): string {
  if (!/^https?:\/\//i.test(rawUrl)) return rawUrl;
  try {
    const url = new URL(rawUrl);
    const host = url.host.replace(/^www\./i, "");
    return host + (url.pathname === "/" ? "" : url.pathname) + url.search + url.hash;
  } catch {
    return rawUrl;
  }
}

function requiresManualSelection(browser: BrowserConfig, tab: BrowserTab): boolean {
  return browser.engine === "search" && !isSearchBridgeTab(tab.id) && (!tab.url || /^search:/i.test(tab.url));
}

export function tabActionTitle(browser: BrowserConfig, tab: BrowserTab): string {
  return requiresManualSelection(browser, tab) ? "Select Manually in Search" : "Switch to Tab";
}

/** One row layout shared by root search, browser search, and nested tab lists. */
export function getBrowserTabProps(
  browser: BrowserConfig,
  window: BrowserWindow,
  tab: BrowserTab,
  showWorkspace = true,
): Pick<List.Item.Props, "title" | "subtitle" | "icon" | "accessories"> {
  return {
    title: tab.title || "Untitled Tab",
    subtitle: {
      value: requiresManualSelection(browser, tab) ? "Select manually in Search" : formatTabUrl(tab.url),
      tooltip: tab.url,
    },
    icon: {
      value: browser.appPath ? { fileIcon: browser.appPath } : Icon.Globe,
      tooltip: [browser.appName, window.title].filter(Boolean).join(" — "),
    },
    accessories: [
      ...(showWorkspace && tab.workspace ? [{ text: tab.workspace, tooltip: `${browser.appName} Space` }] : []),
      ...getWindowAccessories(window),
    ],
  };
}
