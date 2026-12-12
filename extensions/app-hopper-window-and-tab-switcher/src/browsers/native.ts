import type { BrowserConfig, BrowserWindow, BrowserSummary } from "./types";
import { withNativeWindowState } from "./snapshot";
import { rememberSearchTabs, searchSessionVersion } from "./search-session";
import { OSA_TIMEOUT_MS } from "../helpers/applescript";
import { runBrowserHelper } from "../helpers/browser-helper";
import { assertNativeTabTarget } from "../helpers/browser-tab-id";
import { sortWindows } from "../helpers/window-utils";
import { queryWindows, Window } from "../windows";

const engines = {
  chromium: { helper: "chromium-ax", label: "Chromium", subroles: ["AXStandardWindow"] },
  search: { helper: "search-browser", label: "Search", subroles: ["AXStandardWindow"] },
  webkit: { helper: "webkit-ax", label: "WebKit", subroles: ["AXStandardWindow", "AXDialog", "AXSystemDialog"] },
};

function nativeEngine(browser: BrowserConfig) {
  if (browser.engine === "firefox") throw new Error("Firefox uses its own bridge and AX fallback");
  return engines[browser.engine];
}

function parseAXWindows(raw: string, label: string): BrowserWindow[] {
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) throw new Error(`Invalid ${label} window list`);
  return value.map((window) => {
    if (!window || typeof window !== "object" || typeof window.id !== "string" || !Array.isArray(window.tabs)) {
      throw new Error(`Invalid ${label} window`);
    }
    const space =
      typeof window.space === "number" && Number.isSafeInteger(window.space) && window.space > 0
        ? window.space
        : undefined;
    return {
      id: window.id,
      title: typeof window.title === "string" ? window.title : "",
      space,
      ...(label === "Search" && Number.isSafeInteger(window.windowOnlyPID) && window.windowOnlyPID > 0
        ? { windowOnlyPID: window.windowOnlyPID, tabListUnavailable: true, noPublicTabs: window.noPublicTabs === true }
        : {}),
      tabs: window.tabs.map(
        (tab: { id: string; title: string; url: string; workspace?: string; workspaceId?: string }) => {
          if (!tab || typeof tab.id !== "string" || typeof tab.title !== "string" || typeof tab.url !== "string") {
            throw new Error(`Invalid ${label} tab`);
          }
          return {
            id: tab.id,
            title: tab.title,
            url: tab.url,
            ...(typeof tab.workspace === "string" && tab.workspace ? { workspace: tab.workspace } : {}),
            ...(typeof tab.workspaceId === "string" && tab.workspaceId ? { workspaceId: tab.workspaceId } : {}),
          };
        },
      ),
    };
  });
}

function filterNativeWindows(windows: Window[], browser: BrowserConfig): Window[] {
  const matching = windows.filter(
    (win) =>
      win &&
      win.app === browser.appName &&
      Number.isSafeInteger(win.id) &&
      win.id > 0 &&
      (!win.subrole || nativeEngine(browser).subroles.includes(win.subrole)),
  );
  return sortWindows(matching);
}

async function queryNativeWindows(browser: BrowserConfig, signal?: AbortSignal): Promise<Window[]> {
  try {
    const allWindows = await queryWindows(signal, browser);
    return filterNativeWindows(allWindows, browser);
  } catch {
    signal?.throwIfAborted();
    return [];
  }
}

/**
 * Retrieves native browser windows and tabs while retaining each engine's window policy.
 */
export async function getNativeBrowserWindows(
  browser: BrowserConfig,
  preloadedNativeWindows?: Window[],
  signal?: AbortSignal,
): Promise<BrowserWindow[]> {
  signal?.throwIfAborted();
  const appName = browser.appName;
  const engine = nativeEngine(browser);
  const nativeWindows = preloadedNativeWindows
    ? filterNativeWindows(preloadedNativeWindows, browser)
    : await queryNativeWindows(browser, signal);
  signal?.throwIfAborted();
  const payload = JSON.stringify(
    nativeWindows.map((win) => ({
      id: win.id,
      pid: win.pid,
      space: win.space,
      title: win.title,
      documentUrl: win.documentUrl,
    })),
  );
  const list = () => runBrowserHelper(engine.helper, ["list", appName, payload], signal);
  const sessionVersion = searchSessionVersion();
  const started = performance.now();
  const stdout = await list().catch((error: unknown) => {
    signal?.throwIfAborted();
    const appleEventTimedOut = error instanceof Error && "code" in error && error.code === -1712;
    if (browser.engine !== "search" || !appleEventTimedOut || performance.now() - started >= OSA_TIMEOUT_MS / 2) {
      throw error;
    }
    // Rejoin the helper queue once so a pending focus can run before the retry.
    return list();
  });
  signal?.throwIfAborted();
  const windows = parseAXWindows(stdout, engine.label);
  if (browser.engine !== "search") return windows;
  const snapshot = withNativeWindowState(windows, nativeWindows);
  rememberSearchTabs(snapshot, sessionVersion);
  return snapshot;
}

/**
 * Activates a specific tab through the engine's existing native helper.
 */
export async function focusNativeBrowserTab(
  browser: BrowserConfig,
  windowId: string,
  tabId: string,
  expectedTitle = "",
): Promise<void> {
  if (browser.engine === "search") {
    if (/^[a-f0-9]{64}$/.test(tabId)) throw new Error("Search tab list expired. Refresh the list.");
    if (!/^\d+$/.test(windowId) || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(tabId)) {
      throw new Error("Invalid Search tab or window ID");
    }
  } else {
    assertNativeTabTarget(windowId, tabId, nativeEngine(browser).label);
  }

  const appName = browser.appName;
  const engine = nativeEngine(browser);
  // The helper resolves this browser's live window and retained tab reference.
  // Scanning every application's windows first makes focus wait on unrelated apps.
  await runBrowserHelper(engine.helper, ["focus", appName, windowId, tabId, expectedTitle]);
}

/** Count windows and (for a single window) tabs via the native Swift helper. */
export async function getNativeBrowserSummary(
  browser: BrowserConfig,
  preloadedNativeWindows?: Window[],
  signal?: AbortSignal,
): Promise<BrowserSummary> {
  signal?.throwIfAborted();
  // When multiple accessible windows are already known from the native snapshot,
  // the root view only displays the window count and does not need an extra helper call.
  if (
    preloadedNativeWindows &&
    preloadedNativeWindows.length > 1 &&
    preloadedNativeWindows.every((win) => win["has-ax-reference"] !== false)
  ) {
    return { windows: preloadedNativeWindows.length };
  }

  const windows = await getNativeBrowserWindows(browser, preloadedNativeWindows, signal);
  return {
    windows: windows.length,
    tabs: windows.length === 1 && !windows[0].tabListUnavailable ? windows[0].tabs.length : undefined,
  };
}
