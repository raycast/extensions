import { getBrowserByAppName } from "./browsers/registry";
import { createBrowserSnapshot, summarizeBrowserWindows, type BrowserSnapshot } from "./browsers/snapshot";
import type { BrowserConfig, BrowserSummary, BrowserWindow } from "./browsers/types";
import type { AppGroup, AXWindow, Window } from "./windows";

export interface AppWindowData {
  windows?: Window[];
  /** Cached rows may seed the display but cannot scope a live browser scan. */
  isFromCache?: boolean;
  /** Missing browser entries have not been resolved; an empty list is a completed observation. */
  browserTabs: Record<string, BrowserWindow[]>;
  browserCounts: Record<string, BrowserSummary>;
  /** Missing PID entries are unresolved, null means failure, and [] means no AX windows. */
  axWindowsByPid: Record<number, AXWindow[] | null>;
}

export interface BrowserWindowEvidence {
  config: BrowserConfig;
  snapshot: BrowserSnapshot;
  hasNavigation: boolean;
}

interface ProcessWindows {
  native: Window[];
  direct: Window[];
  accessibility: AXWindow[] | null | undefined;
}

export function getAppBrowser(app: AppGroup): BrowserConfig | undefined {
  return (
    app.windows.map((window) => getBrowserByAppName(window.app, app.bundlePath || window.bundlePath)).find(Boolean) ??
    getBrowserByAppName(app.name, app.bundlePath)
  );
}

function alreadyRepresented(window: AXWindow, direct: Window[]): boolean {
  return direct.some(
    (native) =>
      native.title !== "" &&
      native.title === window.title &&
      (!window.subrole || (native.subrole ?? "AXStandardWindow") === window.subrole),
  );
}

function windowSpaces(processes: ProcessWindows[], browser?: BrowserWindowEvidence): (number | undefined)[] {
  const windows = browser?.snapshot.windows;
  const count = browser?.snapshot.summary?.windows;
  if (windows !== undefined) {
    const spaces = windows.map((window) => window.space);
    if ((count ?? 0) > spaces.length) spaces.push(undefined);
    return spaces;
  }
  if (count === 0) return [];

  const spaces = processes.flatMap((process) => {
    const direct = process.direct.map((window) => window.space);
    if (process.direct.length > 0 && process.direct.length === process.native.length) return direct;
    const fallback = process.accessibility;
    return [...direct, ...(fallback ? fallback.map((window) => window.space) : [undefined])];
  });
  if ((count ?? 0) > spaces.length) spaces.push(undefined);
  return spaces;
}

function browserEvidence(
  app: AppGroup,
  data: AppWindowData,
  config: BrowserConfig,
  multipleInstallations: boolean,
): BrowserWindowEvidence {
  let windows: BrowserWindow[] | undefined = data.browserTabs[config.id];
  let summary: BrowserSummary | undefined = data.browserCounts[config.id];
  if (multipleInstallations) {
    // A desktop scan covers all installations. An unpaired companion row
    // needs process evidence before it can be assigned to an app.
    const nativeIds = new Set(app.windows.map((window) => String(window.id)));
    windows = windows?.filter((window) => {
      const nativeId = window.nativeWindowId ?? window.id;
      if (window.browserProcess && !app.pids.includes(window.browserProcess.pid)) return false;
      if (window.nativeWindowId || /^\d+$/.test(nativeId)) return nativeIds.has(nativeId);
      return window.browserProcess !== undefined;
    });
    summary = windows ? summarizeBrowserWindows(windows) : undefined;
  }
  return {
    config,
    snapshot: createBrowserSnapshot(config, {
      nativeWindows: data.isFromCache ? undefined : app.windows,
      windows,
      summary,
    }),
    hasNavigation: app.windows.length > 0 || windows !== undefined || summary !== undefined,
  };
}

/** Interpret source coverage once, retaining native, AX and companion target identities. */
export function getAppWindowEvidence(app: AppGroup, data: AppWindowData, sharedBrowserIds?: ReadonlySet<string>) {
  const config = getAppBrowser(app);
  const shared =
    config &&
    (sharedBrowserIds?.has(config.id) ??
      data.windows?.some((win) => win.app === config.appName && !app.pids.includes(win.pid)));
  const browser = config ? browserEvidence(app, data, config, Boolean(shared)) : undefined;
  const processes = app.pids.map((pid): ProcessWindows => {
    const native = app.windows.filter((window) => window.pid === pid);
    return {
      native,
      direct: native.filter((window) => window["has-ax-reference"] !== false),
      accessibility: data.axWindowsByPid[pid],
    };
  });
  const directWindows = app.windows.filter((window) => window["has-ax-reference"] !== false);
  return {
    browser,
    directWindows,
    accessibility: {
      windows: processes.flatMap((process) => process.accessibility ?? []),
      searchWindows: processes.flatMap((process) =>
        (process.accessibility ?? []).filter((window) => !alreadyRepresented(window, process.direct)),
      ),
      resolved: processes.every((process) => Array.isArray(process.accessibility)),
      isOnlySource: directWindows.length === 0,
    },
    windowSpaces: windowSpaces(processes, browser),
  };
}

export type AppWindowEvidence = ReturnType<typeof getAppWindowEvidence>;
export type AppWindowEvidenceMap = ReadonlyMap<string, AppWindowEvidence>;

export function buildAppWindowEvidenceMap(apps: readonly AppGroup[], data: AppWindowData): AppWindowEvidenceMap {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const app of apps) {
    const browser = getAppBrowser(app);
    if (!browser) continue;
    if (seen.has(browser.id)) shared.add(browser.id);
    seen.add(browser.id);
  }
  return new Map(apps.map((app) => [app.id, getAppWindowEvidence(app, data, shared)]));
}
