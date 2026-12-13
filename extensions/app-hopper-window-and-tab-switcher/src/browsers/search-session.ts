import type { BrowserWindow } from "./types";

// Search issues opaque UUIDs that only the process that listed them can resolve.
let handles = new Set<string>();

// undefined before the first observation, null after exit, [] for a live empty list.
let latest: BrowserWindow[] | null | undefined;
// The drill-down can offer live companion targets before native Space
// reconciliation. The desktop cache and root search only see complete lists.
let provisional: BrowserWindow[] | undefined;
let issuedHandles = false;
let generation = 0;
type SessionEvent = "listed" | "ended";
const viewListeners = new Set<() => void>();
const listeners = new Set<(event: SessionEvent) => void>();

export function searchSessionVersion() {
  return generation;
}

export function searchSessionSnapshot() {
  return latest;
}

export function searchViewSnapshot() {
  return latest === undefined ? provisional : latest;
}

export function observeSearchView(listener: () => void) {
  viewListeners.add(listener);
  return () => {
    viewListeners.delete(listener);
  };
}

function notifyView() {
  for (const listener of viewListeners) listener();
}

export function offerSearchTabs(windows: BrowserWindow[], version: number) {
  if (version !== generation || latest !== undefined) return;
  provisional = windows;
  notifyView();
  return () => {
    if (provisional !== windows) return;
    provisional = undefined;
    notifyView();
  };
}

export function rememberSearchTabs(windows: BrowserWindow[], version: number) {
  if (version !== generation) throw new Error("Search tab list expired. Refresh the list.");
  provisional = undefined;
  latest = windows;
  handles = new Set(windows.flatMap((window) => window.tabs.map((tab) => tab.id)));
  issuedHandles ||= handles.size > 0;
  notifyView();
  for (const listener of listeners) listener("listed");
}

export function isLiveSearchTab(id: string) {
  return handles.has(id);
}

export function hasExpiredSearchTabs(data: BrowserWindow[] | BrowserWindow | null | undefined) {
  if (!data || latest === undefined) return false;
  const windows = Array.isArray(data) ? data : [data];
  return windows.some((window) => window.tabs.some((tab) => !isLiveSearchTab(tab.id)));
}

export function observeSearchSession(listener: (event: SessionEvent) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function onSearchSessionEnd(listener: () => void) {
  return observeSearchSession((event) => {
    if (event === "ended") listener();
  });
}

export function endSearchSession() {
  generation++;
  // A failed replacement has issued no handles. Never start a restart loop.
  const hadEarlyTabs = provisional !== undefined;
  provisional = undefined;
  latest = null;
  handles.clear();
  if (!issuedHandles) {
    // Clear visible early actions without scheduling a replacement helper.
    if (hadEarlyTabs) notifyView();
    return;
  }
  issuedHandles = false;
  notifyView();
  for (const listener of listeners) listener("ended");
}
