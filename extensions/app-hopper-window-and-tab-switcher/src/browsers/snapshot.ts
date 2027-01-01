import type { Window } from "../windows";
import type { BrowserConfig, BrowserInstallation, BrowserSummary, BrowserTab, BrowserWindow } from "./types";

interface BrowserSnapshotData {
  /** Omitted data requests live discovery; [] is a known empty native observation. */
  nativeWindows?: Window[];
  windows?: BrowserWindow[];
  summary?: BrowserSummary;
}

export interface BrowserSnapshot extends BrowserSnapshotData {
  browser: BrowserConfig;
  key: string;
}

/** Keep browser data paired with the native snapshot used to discover it. */
export function createBrowserSnapshot(browser: BrowserConfig, data: BrowserSnapshotData = {}): BrowserSnapshot {
  const nativeWindows = data.nativeWindows?.filter(
    (window) =>
      window.app === browser.appName &&
      (!browser.appPath || !window.bundlePath || window.bundlePath === browser.appPath),
  );
  return {
    ...data,
    browser,
    nativeWindows,
    key: JSON.stringify([
      browser.id,
      browser.appName,
      browser.engine,
      browser.appPath,
      nativeWindows,
      browser.installation,
    ]),
  };
}

/** Root results and live drill-downs must agree on who owns a shared browser row. */
export function windowsForInstallation(
  windows: BrowserWindow[],
  installation: BrowserInstallation,
  native = installation.windows,
) {
  const owners = new Map(
    native.filter((win) => installation.pids.includes(win.pid)).map((win) => [String(win.id), win.pid]),
  );
  return windows.filter((window) => {
    const pid = window.browserProcess?.pid ?? window.windowOnlyPID;
    if (pid !== undefined && !installation.pids.includes(pid)) return false;
    const id = window.nativeWindowId ?? window.id;
    if (!window.nativeWindowId && !/^\d+$/.test(id)) return window.browserProcess !== undefined;
    const owner = owners.get(id);
    return owner !== undefined && (pid === undefined || pid === owner);
  });
}

/** Alternate native observations remain reachable without claiming they are extra windows. */
export function partitionBrowserWindows(windows: BrowserWindow[]) {
  const ids = new Set(windows.map((window) => window.id));
  const primaryWindows: BrowserWindow[] = [];
  const unmatchedWindows: BrowserWindow[] = [];
  for (const window of windows) {
    const target = window.possibleDuplicateOf?.some((id) => ids.has(id)) ? unmatchedWindows : primaryWindows;
    target.push(window);
  }
  return { primaryWindows, unmatchedWindows };
}

export function summarizeBrowserWindows(windows: BrowserWindow[]): BrowserSummary {
  const { unmatchedWindows } = partitionBrowserWindows(windows);
  if (unmatchedWindows.length) {
    const ids = new Set(windows.map((window) => window.id));
    const candidates = new Set(
      unmatchedWindows.flatMap((window) => window.possibleDuplicateOf!.filter((id) => ids.has(id))),
    );
    return {
      windows: windows.length - Math.min(unmatchedWindows.length, candidates.size),
      windowCountUncertain: true,
    };
  }
  const single = windows.length === 1 ? windows[0] : undefined;
  return { windows: windows.length, tabs: single && !single.tabListUnavailable ? single.tabs.length : undefined };
}

export function samePage(previous: BrowserTab, tab: BrowserTab) {
  return (
    tab.title === previous.title &&
    tab.url === previous.url &&
    (previous.workspaceId ? tab.workspaceId === previous.workspaceId : tab.workspace === previous.workspace)
  );
}

export function uniqueMatchingTab(window: BrowserWindow, previous: BrowserTab) {
  if (!previous.url) return undefined;
  const matches = [...window.tabs, ...(window.urlSearchTabs ?? [])].filter((tab) => samePage(previous, tab));
  return matches.length === 1 ? matches[0] : undefined;
}

/** Retain enrichment only for the same native window/process identities. */
export function retainBrowserSnapshot(previous: BrowserSnapshot, nativeWindows: Window[]): BrowserSnapshot {
  const next = createBrowserSnapshot(previous.browser, { nativeWindows });
  const before = previous.nativeWindows ?? [];
  const after = next.nativeWindows ?? [];
  const sameWindows =
    before.length === after.length &&
    after.every((window) => before.some((candidate) => candidate.id === window.id && candidate.pid === window.pid));
  if (sameWindows) return { ...next, windows: previous.windows, summary: previous.summary };
  if (!before.length) return next;

  const retained = (previous.windows ?? []).filter((window) =>
    after.some(
      (candidate) =>
        String(candidate.id) === (window.nativeWindowId ?? window.id) &&
        before.some((old) => old.id === candidate.id && old.pid === candidate.pid),
    ),
  );
  return {
    ...next,
    windows: retained.length ? retained : undefined,
    summary: {
      windows: after.length,
      tabs: after.length === 1 && retained.length === 1 ? summarizeBrowserWindows(retained).tabs : undefined,
    },
  };
}

export function withNativeWindowState(windows: BrowserWindow[], nativeWindows: Window[]) {
  // Match window state by verified native identity; unmapped bridge IDs receive only app-wide facts.
  const allHidden = nativeWindows.length > 0 && nativeWindows.every((window) => window.isHidden === true);
  const allMinimized = nativeWindows.length > 0 && nativeWindows.every((window) => window.isMinimized === true);
  return windows.map((window) => {
    const native = nativeWindows.find((candidate) => String(candidate.id) === (window.nativeWindowId ?? window.id));
    return {
      ...window,
      space: window.space ?? (native?.space && native.space > 0 ? native.space : undefined),
      isHidden: native?.isHidden ?? (allHidden ? true : undefined),
      isMinimized: native?.isMinimized ?? (allMinimized ? true : undefined),
    };
  });
}
