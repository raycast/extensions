import type { BrowserConfig, BrowserWindow } from "./types";
import { focusNativeBrowserTab, getNativeBrowserWindows } from "./native";
import { focusFirefoxTab, getFirefoxWindows } from "./firefox";
import { queryWindows, type Window } from "../windows";
import { createBrowserSnapshot, withNativeWindowState } from "./snapshot";
import { createScanPool } from "./shared-scan";
import { searchScanKey } from "./search-snapshot";

const scanNative = createScanPool<Window[]>();
const scanWindows = createScanPool<BrowserWindow[]>();

export async function getBrowserWindows(
  browser: BrowserConfig,
  preloadedNativeWindows?: Window[],
  signal?: AbortSignal,
): Promise<BrowserWindow[]> {
  let native = preloadedNativeWindows;
  if (native === undefined) {
    const scope = JSON.stringify([browser.appName, browser.appPath]);
    try {
      native = await scanNative(scope, signal, (shared) => queryWindows(shared, browser));
    } catch {
      signal?.throwIfAborted();
      native = [];
    }
  }
  signal?.throwIfAborted();
  const { key, nativeWindows = [] } = createBrowserSnapshot(browser, { nativeWindows: native });
  const scanKey = browser.engine === "search" ? searchScanKey(browser, nativeWindows) : key;
  return scanWindows(scanKey, signal, (shared) => readBrowserWindows(browser, nativeWindows, shared));
}

async function readBrowserWindows(
  browser: BrowserConfig,
  nativeWindows: Window[],
  signal: AbortSignal,
): Promise<BrowserWindow[]> {
  const windows =
    browser.engine === "firefox"
      ? await getFirefoxWindows(browser, nativeWindows, signal)
      : await getNativeBrowserWindows(browser, nativeWindows, signal);
  signal.throwIfAborted();

  // Search registers its complete, enriched list before notifying mounted views.
  return browser.engine === "search" ? windows : withNativeWindowState(windows, nativeWindows);
}

export async function focusBrowserTab(
  browser: BrowserConfig,
  window: BrowserWindow,
  tab: BrowserWindow["tabs"][number],
) {
  if (browser.engine === "firefox") {
    return focusFirefoxTab(window.id, tab.id, browser, tab.title, window.nativeWindowId);
  }
  return focusNativeBrowserTab(browser, window.id, tab.id, tab.title, tab.url);
}
