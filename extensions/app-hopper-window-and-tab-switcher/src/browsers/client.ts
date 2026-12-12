import type { BrowserConfig, BrowserWindow } from "./types";
import { focusNativeBrowserTab, getNativeBrowserSummary, getNativeBrowserWindows } from "./native";
import { focusFirefoxTab, getFirefoxSummary, getFirefoxWindows } from "./firefox";
import { queryWindows, type Window } from "../windows";
import { createBrowserSnapshot, withNativeWindowState } from "./snapshot";
import { searchSessionVersion } from "./search-session";

interface BrowserScan<T> {
  controller: AbortController;
  promise: Promise<T>;
  consumers: number;
  settled: boolean;
}

const pendingNative = new Map<string, BrowserScan<Window[]>>();
const pendingWindows = new Map<string, BrowserScan<BrowserWindow[]>>();

/** Each caller owns its wait; only the last departing caller cancels shared work. */
function joinScan<T>(scan: BrowserScan<T>, signal?: AbortSignal): Promise<T> {
  scan.consumers++;
  return new Promise((resolve, reject) => {
    let complete = false;
    function finish(callback: () => void) {
      if (complete) return;
      complete = true;
      signal?.removeEventListener("abort", cancel);
      scan.consumers--;
      if (!scan.consumers && !scan.settled) scan.controller.abort();
      callback();
    }
    const cancel = () => finish(() => reject(signal!.reason));
    signal?.addEventListener("abort", cancel, { once: true });
    scan.promise.then(
      (windows) => finish(() => resolve(windows)),
      (error) => finish(() => reject(error)),
    );
    if (signal?.aborted) cancel();
  });
}

function shareScan<T>(
  pending: Map<string, BrowserScan<T>>,
  key: string,
  signal: AbortSignal | undefined,
  load: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  signal?.throwIfAborted();
  const existing = pending.get(key);
  if (existing) return joinScan(existing, signal);

  const controller = new AbortController();
  const scan: BrowserScan<T> = {
    controller,
    promise: load(controller.signal),
    consumers: 0,
    settled: false,
  };
  pending.set(key, scan);
  const clear = () => {
    if (pending.get(key) === scan) pending.delete(key);
  };
  controller.signal.addEventListener("abort", clear, { once: true });
  const settled = () => {
    scan.settled = true;
    controller.signal.removeEventListener("abort", clear);
    clear();
  };
  void scan.promise.then(settled, settled);
  return joinScan(scan, signal);
}

export async function getBrowserWindows(
  browser: BrowserConfig,
  preloadedNativeWindows?: Window[],
  signal?: AbortSignal,
): Promise<BrowserWindow[]> {
  let native = preloadedNativeWindows;
  if (native === undefined) {
    const scope = JSON.stringify([browser.appName, browser.appPath]);
    try {
      native = await shareScan(pendingNative, scope, signal, (shared) => queryWindows(shared, browser));
    } catch {
      signal?.throwIfAborted();
      native = [];
    }
  }
  signal?.throwIfAborted();
  const { key, nativeWindows = [] } = createBrowserSnapshot(browser, { nativeWindows: native });
  // Never join the dying process's pending scan from its own exit notification.
  const scanKey = browser.engine === "search" ? `${searchSessionVersion()}:${key}` : key;
  return shareScan(pendingWindows, scanKey, signal, (shared) => readBrowserWindows(browser, nativeWindows, shared));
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

export async function getBrowserSummary(browser: BrowserConfig, nativeWindows?: Window[], signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (browser.engine === "firefox") return getFirefoxSummary(browser, nativeWindows, signal);
  return getNativeBrowserSummary(browser, nativeWindows, signal);
}

export async function focusBrowserTab(
  browser: BrowserConfig,
  window: BrowserWindow,
  tab: BrowserWindow["tabs"][number],
) {
  if (browser.engine === "firefox") {
    return focusFirefoxTab(window.id, tab.id, browser, tab.title, window.nativeWindowId);
  }
  return focusNativeBrowserTab(browser, window.id, tab.id, tab.title);
}
