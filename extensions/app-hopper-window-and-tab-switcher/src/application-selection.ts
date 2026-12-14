import type { AppWindowData, AppWindowEvidenceMap } from "./app-window-evidence";
import { samePage, uniqueMatchingTab } from "./browsers/snapshot";
import type { BrowserWindow } from "./browsers/types";
import { compareSearchResults, type SearchResult } from "./search-results";
import type { AppGroup } from "./windows";

export type ResultGroup = { id: string; title?: string; items: SearchResult[] };

interface Observation {
  apps: AppGroup[];
  evidence: AppWindowEvidenceMap;
  data: AppWindowData;
}

export interface Selection {
  cached: BrowserWindow[];
  target?: SearchResult;
  held?: ResultGroup[];
}

export function initialSelection(data: AppWindowData): Selection {
  return { cached: data.isFromCache ? Object.values(data.browserTabs).flat() : [] };
}

/** A selected target may have changed its title and stopped matching the query. */
function resolveTarget(result: SearchResult, { apps, evidence }: Observation): SearchResult | undefined {
  const app = apps.find((candidate) => candidate.id === result.app.id);
  if (!app) return undefined;
  switch (result.kind) {
    case "app":
      return { ...result, app };
    case "window": {
      const window = app.windows.find(
        (candidate) => candidate.pid === result.window.pid && candidate.id === result.window.id,
      );
      if (!window) return undefined;
      const { config: browser, snapshot } = evidence.get(app.id)?.browser ?? {};
      const browserWindow = snapshot?.windows?.find(
        (candidate) => (candidate.nativeWindowId ?? candidate.id) === String(window.id),
      );
      return { ...result, app, window, browser, browserWindow };
    }
    case "ax-window": {
      if (!app.pids.includes(result.window.pid)) return undefined;
      const window = evidence
        .get(app.id)
        ?.accessibility.windows.find(
          (candidate) =>
            candidate.pid === result.window.pid &&
            candidate.index === result.window.index &&
            candidate.title === result.window.title &&
            candidate.subrole === result.window.subrole,
        );
      return window ? { ...result, app, window } : undefined;
    }
    case "tab": {
      const browser = evidence.get(app.id)?.browser;
      if (!browser || browser.config.id !== result.browser.id || browser.config.appPath !== result.browser.appPath)
        return undefined;
      const window = browser.snapshot.windows?.find((candidate) => candidate.id === result.window.id);
      const tab =
        window?.tabs.find((candidate) => candidate.id === result.tab.id) ??
        window?.urlSearchTabs?.find((candidate) => candidate.id === result.tab.id);
      return window && tab ? { ...result, app, window, tab } : undefined;
    }
  }
}

/** Only a unique, fully identified cached page can follow a new live handle. */
function replacementTab(vanished: SearchResult, candidates: readonly SearchResult[]): SearchResult | undefined {
  if (vanished.kind !== "tab" || !vanished.tab.url) return undefined;
  const previous = vanished.tab;
  if (!uniqueMatchingTab(vanished.window, previous)) return undefined;

  const windowId = vanished.window.nativeWindowId ?? vanished.window.id;
  const matches = candidates.filter(
    (candidate): candidate is Extract<SearchResult, { kind: "tab" }> =>
      candidate.kind === "tab" &&
      candidate.app.id === vanished.app.id &&
      candidate.browser.id === vanished.browser.id &&
      candidate.browser.appPath === vanished.browser.appPath &&
      (candidate.window.nativeWindowId ?? candidate.window.id) === windowId &&
      samePage(previous, candidate.tab),
  );
  return matches.length === 1 && uniqueMatchingTab(matches[0].window, previous) ? matches[0] : undefined;
}

/** Preserve the positions of surviving apps. New apps join their current section. */
function retainPositions(held: ResultGroup[], current: ResultGroup[]) {
  const remaining = new Map(current.flatMap((group) => group.items.map((item) => [item.id, item] as const)));
  const groups: ResultGroup[] = [];
  let changed = false;
  for (const group of held) {
    const items: SearchResult[] = [];
    for (const old of group.items) {
      const item = remaining.get(old.id);
      if (item) {
        items.push(item);
        remaining.delete(item.id);
      }
    }
    if (items.length !== group.items.length) changed = true;
    if (items.length) groups.push({ ...group, items });
  }
  for (const group of current) {
    const added = group.items.filter((item) => remaining.has(item.id));
    if (!added.length) continue;
    changed = true;
    const existing = groups.find((entry) => entry.id === group.id);
    if (existing) existing.items.push(...added);
    else groups.push({ ...group, items: added });
  }
  return { groups, held: changed ? groups : held };
}

function rankedResults(matches: SearchResult[], selection: Selection, observation: Observation) {
  const previous = selection.target;
  let target = previous && matches.find((item) => item.id === previous.id);
  if (previous && !target) {
    target = resolveTarget(previous, observation);
    if (target) matches = [...matches, target].sort(compareSearchResults);
    else if (previous.kind === "tab" && selection.cached.includes(previous.window) && !observation.data.isFromCache) {
      target = replacementTab(previous, matches);
    }
  }
  const groups = [
    { id: "search:applications", title: "Applications", items: matches.filter((item) => item.kind === "app") },
    { id: "search:content", title: "Tabs and Windows", items: matches.filter((item) => item.kind !== "app") },
  ].filter((group) => group.items.length);
  return { groups, target, held: undefined };
}

/** Only windows from the initial cache can transfer selection to a new tab ID. */
export function applicationResults(
  selection: Selection,
  observation: Observation,
  results: { matches: SearchResult[] } | { sections: ResultGroup[] },
) {
  let cached = selection.cached;
  if (cached.length) {
    const current = new Set(Object.values(observation.data.browserTabs).flat());
    const retained = cached.filter((window) => current.has(window));
    if (retained.length !== cached.length) cached = retained;
  }
  if ("matches" in results) return { cached, ...rankedResults(results.matches, selection, observation) };
  const { groups, held } = selection.held
    ? retainPositions(selection.held, results.sections)
    : { groups: results.sections, held: undefined };
  const target =
    selection.target && groups.flatMap((group) => group.items).find((item) => item.id === selection.target?.id);
  return { groups, held, target, cached };
}
