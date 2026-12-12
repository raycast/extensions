import type { BrowserWindow } from "./types";

// Search issues opaque UUIDs that only the process that listed them can resolve.
let handles = new Set<string>();

// undefined before the first observation, null after exit, [] for a live empty list.
let latest: BrowserWindow[] | null | undefined;
let issuedHandles = false;
let generation = 0;
type SessionEvent = "listed" | "ended";
const listeners = new Set<(event: SessionEvent) => void>();

export function searchSessionVersion() {
  return generation;
}

export function searchSessionSnapshot() {
  return latest;
}

export function rememberSearchTabs(windows: BrowserWindow[], version: number) {
  if (version !== generation) throw new Error("Search tab list expired. Refresh the list.");
  latest = windows;
  handles = new Set(windows.flatMap((window) => window.tabs.map((tab) => tab.id)));
  issuedHandles ||= handles.size > 0;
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
  latest = null;
  handles.clear();
  if (!issuedHandles) return;
  issuedHandles = false;
  for (const listener of listeners) listener("ended");
}
