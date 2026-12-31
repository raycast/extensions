import { uniqueMatchingTab } from "./snapshot";
import type { Window } from "../windows";
import type { BrowserWindow } from "./types";

export type SearchPreviewWindow = BrowserWindow & { pid: number };

/** Keep display data separate from the live tab index. Never carry a helper handle across launches. */
export function searchPreviewWindows(windows: Window[], cached: BrowserWindow[] = []): SearchPreviewWindow[] {
  if (!cached.length) return [];
  const owners = new Map(windows.filter((win) => win.app === "Search").map((win) => [String(win.id), win.pid]));
  return cached.flatMap(({ id, title, tabs, windowOnlyPID }) => {
    const pid = owners.get(id);
    if (!pid || windowOnlyPID || !tabs.length) return [];
    return [{ id, title, pid, tabs: tabs.map((tab, index) => ({ ...tab, id: `preview-${index}` })) }];
  });
}

/** Resolve a selected preview once, without treating its position as the live tab's position. */
export function resolvePreviewSelection(selected: string | undefined, preview: BrowserWindow[], live: BrowserWindow[]) {
  if (!selected?.includes(":preview-")) return selected;
  for (const window of preview) {
    const previous = window.tabs.find((tab) => `tab:${window.id}:${tab.id}` === selected);
    if (!previous) continue;
    const current = live.find((candidate) => candidate.id === window.id);
    if (!current || !uniqueMatchingTab(window, previous)) return undefined;
    const match = uniqueMatchingTab(current, previous);
    return match ? `tab:${current.id}:${match.id}` : undefined;
  }
  return undefined;
}
