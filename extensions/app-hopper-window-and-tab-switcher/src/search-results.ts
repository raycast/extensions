import {
  getAppBrowser,
  buildAppWindowEvidenceMap,
  type AppWindowEvidence,
  type AppWindowEvidenceMap,
} from "./app-window-evidence";
import type { BrowserConfig, BrowserWindow, BrowserTab } from "./browsers/types";
import type { AppGroup, Window, AXWindow } from "./windows";
import {
  compileSearchQuery,
  normalizeSearchText,
  scoreNormalizedFields,
  SEARCH_WEIGHT as W,
  type CompiledSearchQuery,
  type SearchField,
} from "./helpers/search";

type ResultContext = { id: string; app: AppGroup; score: number };
export type SearchResult = ResultContext &
  (
    | { kind: "app" }
    | { kind: "window"; window: Window; browser?: BrowserConfig; browserWindow?: BrowserWindow }
    | { kind: "ax-window"; window: AXWindow }
    | { kind: "tab"; browser: BrowserConfig; window: BrowserWindow; tab: BrowserTab }
  );
export type BrowserSearchResult = { score: number; window: BrowserWindow } & (
  { kind: "window" } | { kind: "tab"; tab: BrowserTab }
);

interface IndexedTab {
  readonly tab: BrowserTab;
  readonly title: string;
  readonly url: string;
  readonly workspace: string;
  readonly fields: readonly SearchField[];
}

interface IndexedBrowserWindow {
  readonly window: BrowserWindow;
  readonly key: string;
  readonly title: string;
  readonly windowFields: readonly SearchField[];
  readonly tabs: readonly IndexedTab[];
  readonly urlSearchTabs: readonly IndexedTab[];
}

interface IndexedDirectWindow {
  readonly id: string;
  readonly windowId: string;
  readonly window: Window;
  readonly title: string;
  readonly fields: readonly SearchField[];
  readonly browserWindow?: BrowserWindow;
}

interface IndexedAXWindow {
  readonly id: string;
  readonly window: AXWindow;
  readonly title: string;
  readonly fields: readonly SearchField[];
}

interface IndexedApp {
  readonly app: AppGroup;
  readonly normalizedName: string;
  readonly appFields: readonly SearchField[];
  readonly browser?: BrowserConfig;
  readonly browserWindows: readonly IndexedBrowserWindow[];
  readonly singleAppNamedWindow: boolean;
  readonly directWindows: readonly IndexedDirectWindow[];
  readonly axWindows: readonly IndexedAXWindow[];
}

export interface ApplicationSearchIndex {
  readonly entries: readonly IndexedApp[];
}

const resultOrder = new Intl.Collator(undefined, { numeric: true });
const normalizedOrderCache = new WeakMap<SearchResult, readonly string[]>();

function resultOrderFields(result: SearchResult): string[] {
  const title =
    result.kind === "app" ? result.app.name : result.kind === "tab" ? result.tab.title : result.window.title;
  const windowId =
    result.kind === "app"
      ? ""
      : result.kind === "tab"
        ? (result.window.nativeWindowId ?? result.window.id)
        : result.kind === "window"
          ? String(result.window.id)
          : `${result.window.pid}:${result.window.index}`;
  // Session-scoped tab IDs must not determine the order after a helper restarts.
  return [result.app.name, title, result.kind === "tab" ? result.tab.url : "", result.app.id, windowId];
}

function getNormalizedOrderFields(result: SearchResult): readonly string[] {
  const cached = normalizedOrderCache.get(result);
  if (cached) return cached;
  const computed = resultOrderFields(result).map(normalizeSearchText);
  normalizedOrderCache.set(result, computed);
  return computed;
}

/** Rank matches consistently, independently of app recency and browser query arrival. */
export function compareSearchResults(a: SearchResult, b: SearchResult): number {
  if (a.score !== b.score) return b.score - a.score;
  const left = getNormalizedOrderFields(a);
  const right = getNormalizedOrderFields(b);
  for (let index = 0; index < left.length; index++) {
    const first = left[index];
    const second = right[index];
    if (first === second) continue;
    const order = resultOrder.compare(first, second);
    if (order) return order;
    return first < second ? -1 : 1;
  }
  return 0;
}

/** Resolve held rows from live identities, even when search filtering hides them. */
export function resolveSearchResult(
  result: SearchResult,
  apps: AppGroup[],
  browserTabs: Record<string, BrowserWindow[]>,
  axWindowsByPid: Record<number, AXWindow[] | null>,
  evidenceByAppId?: AppWindowEvidenceMap,
): SearchResult | undefined {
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
      const browser = getAppBrowser(app);
      const browserWindow = browserTabs[browser?.id ?? ""]?.find(
        (candidate) => (candidate.nativeWindowId ?? candidate.id) === String(window.id),
      );
      return { ...result, app, window, browser, browserWindow };
    }
    case "ax-window": {
      if (!app.pids.includes(result.window.pid)) return undefined;
      const window = axWindowsByPid[result.window.pid]?.find(
        (candidate) =>
          candidate.index === result.window.index &&
          candidate.title === result.window.title &&
          candidate.subrole === result.window.subrole,
      );
      return window ? { ...result, app, window } : undefined;
    }
    case "tab": {
      const evidence =
        evidenceByAppId ?? buildAppWindowEvidenceMap(apps, { browserTabs, axWindowsByPid, browserCounts: {} });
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
export function resolveReplacementSearchResult(
  vanished: SearchResult,
  candidates: readonly SearchResult[],
): SearchResult | undefined {
  if (vanished.kind !== "tab" || !vanished.tab.url) return undefined;
  const previous = vanished.tab;
  const samePage = (tab: BrowserTab) =>
    tab.title === previous.title &&
    tab.url === previous.url &&
    (previous.workspaceId ? tab.workspaceId === previous.workspaceId : tab.workspace === previous.workspace);
  const unique = (window: BrowserWindow) =>
    [...window.tabs, ...(window.urlSearchTabs ?? [])].filter(samePage).length === 1;
  if (!unique(vanished.window)) return undefined;

  const windowId = vanished.window.nativeWindowId ?? vanished.window.id;
  const matches = candidates.filter(
    (candidate): candidate is Extract<SearchResult, { kind: "tab" }> =>
      candidate.kind === "tab" &&
      candidate.app.id === vanished.app.id &&
      candidate.browser.id === vanished.browser.id &&
      candidate.browser.appPath === vanished.browser.appPath &&
      (candidate.window.nativeWindowId ?? candidate.window.id) === windowId &&
      samePage(candidate.tab),
  );
  return matches.length === 1 && unique(matches[0].window) ? matches[0] : undefined;
}

function tabFields(
  title: string,
  url: string,
  workspace: string | undefined,
  appContext: SearchField,
  windowContext: SearchField,
): SearchField[] {
  const fields = [
    { value: title, weight: W.title },
    { value: url, weight: W.url },
  ];
  if (workspace) fields.push({ value: workspace, weight: W.context });
  fields.push(appContext, windowContext);
  return fields;
}

export function tabSearchFields(tab: BrowserTab, appName: string, windowTitle: string) {
  return tabFields(
    tab.title,
    tab.url,
    tab.workspace,
    { value: appName, weight: W.context },
    { value: windowTitle, weight: W.context },
  );
}

function tabTerms(terms: readonly string[], appName: string) {
  const unexplainedByApp = terms.filter((term) => !appName.includes(term));
  return { unexplainedByApp, contentTerms: unexplainedByApp.length ? unexplainedByApp : terms };
}

function matchesUrlOnly(terms: readonly string[], title: string, url: string) {
  return terms.some((term) => !title.includes(term) && url.includes(term));
}

export function searchableTabs(window: BrowserWindow, appName: string, query: string) {
  if (!window.urlSearchTabs?.length) return window.tabs;
  const { unexplainedByApp } = tabTerms(compileSearchQuery(query).terms, normalizeSearchText(appName));
  const windowTitle = normalizeSearchText(window.title);
  const terms = unexplainedByApp.filter((term) => !windowTitle.includes(term));
  const urlMatches = window.urlSearchTabs.filter((tab) =>
    matchesUrlOnly(terms, normalizeSearchText(tab.title), normalizeSearchText(tab.url)),
  );
  return [...window.tabs, ...urlMatches];
}

function indexTab(tab: BrowserTab, appContextField: SearchField, windowContextField: SearchField): IndexedTab {
  const title = normalizeSearchText(tab.title);
  const url = normalizeSearchText(tab.url);
  const workspace = tab.workspace ? normalizeSearchText(tab.workspace) : "";
  const fields = tabFields(title, url, workspace, appContextField, windowContextField);
  return { tab, title, url, workspace, fields };
}

function indexBrowserWindow(window: BrowserWindow, appContextField: SearchField): IndexedBrowserWindow {
  const title = normalizeSearchText(window.title);
  const windowContextField: SearchField = { value: title, weight: W.context };
  return {
    window,
    key: window.nativeWindowId ?? window.id,
    title,
    windowFields: [{ value: title, weight: W.title }, appContextField],
    tabs: window.tabs.map((tab) => indexTab(tab, appContextField, windowContextField)),
    urlSearchTabs: window.urlSearchTabs?.length
      ? window.urlSearchTabs.map((tab) => indexTab(tab, appContextField, windowContextField))
      : [],
  };
}

function matchingIndexedTabs(
  window: IndexedBrowserWindow,
  unexplainedByApp: readonly string[],
  contentTerms: readonly string[],
  compiled: CompiledSearchQuery,
): { tab: BrowserTab; score: number }[] {
  if (compiled.terms.length === 0) return [];
  const matches: { tab: BrowserTab; score: number }[] = [];

  for (let index = 0; index < window.tabs.length; index++) {
    const entry = window.tabs[index];
    let hasContent = false;
    for (let termIndex = 0; termIndex < contentTerms.length; termIndex++) {
      const term = contentTerms[termIndex];
      if (entry.title.includes(term) || entry.url.includes(term) || entry.workspace.includes(term)) {
        hasContent = true;
        break;
      }
    }
    if (!hasContent) continue;
    const score = scoreNormalizedFields(compiled, entry.fields);
    if (score !== null) matches.push({ tab: entry.tab, score });
  }

  if (window.urlSearchTabs.length > 0 && unexplainedByApp.length > 0) {
    const unexplainedByWindow = unexplainedByApp.filter((term) => !window.title.includes(term));
    if (unexplainedByWindow.length > 0) {
      for (let index = 0; index < window.urlSearchTabs.length; index++) {
        const entry = window.urlSearchTabs[index];
        if (!matchesUrlOnly(unexplainedByWindow, entry.title, entry.url)) continue;
        const score = scoreNormalizedFields(compiled, entry.fields);
        if (score !== null) matches.push({ tab: entry.tab, score });
      }
    }
  }

  return matches;
}

function hasSingleAppNamedWindow(app: AppGroup, evidence: AppWindowEvidence): boolean {
  // Count source windows before title-based target deduplication.
  if (app.windows.length > 1) return false;
  if (evidence.accessibility.windows.length > 1) return false;
  // Space evidence also accounts for browser windows and unresolved process observations.
  if (evidence.windowSpaces.length !== 1) return false;
  const windowTargets = [...evidence.directWindows, ...evidence.accessibility.searchWindows];
  if (windowTargets.length !== 1) return false;
  return normalizeSearchText(windowTargets[0].title).trim() === normalizeSearchText(app.name).trim();
}

/** Pre-normalize target fields once per snapshot so keystrokes only normalize the query. */
export function createApplicationSearchIndex(
  apps: readonly AppGroup[],
  browserTabs: Record<string, BrowserWindow[]>,
  axWindowsByPid: Record<number, AXWindow[] | null>,
  sharedEvidenceByAppId?: AppWindowEvidenceMap,
): ApplicationSearchIndex {
  const evidenceByAppId =
    sharedEvidenceByAppId ?? buildAppWindowEvidenceMap(apps, { browserTabs, axWindowsByPid, browserCounts: {} });
  const entries = apps.map((app): IndexedApp => {
    const evidence = evidenceByAppId.get(app.id)!;
    const normalizedName = normalizeSearchText(app.name);
    const appContextField: SearchField = { value: normalizedName, weight: W.context };
    const appFields: SearchField[] = [
      { value: normalizedName, weight: W.app },
      ...app.windows.map((window) => ({ value: normalizeSearchText(window.app), weight: W.app })),
    ];
    const browser = evidence.browser?.config;
    const cachedWindows = evidence.browser?.snapshot.windows ?? [];
    const browserWindowByKey = new Map<string, BrowserWindow>();
    for (const candidate of cachedWindows) {
      const key = candidate.nativeWindowId ?? candidate.id;
      if (!browserWindowByKey.has(key)) browserWindowByKey.set(key, candidate);
    }
    const browserWindows = browser ? cachedWindows.map((window) => indexBrowserWindow(window, appContextField)) : [];
    const directWindows = evidence.directWindows.map((window): IndexedDirectWindow => {
      const windowId = String(window.id);
      const title = normalizeSearchText(window.title);
      return {
        id: `window:${window.pid}:${window.id}`,
        windowId,
        window,
        title,
        fields: [{ value: title, weight: W.title }, appContextField],
        browserWindow: browserWindowByKey.get(windowId),
      };
    });
    const axWindows = evidence.accessibility.searchWindows.map((window): IndexedAXWindow => {
      const title = normalizeSearchText(window.title);
      return {
        // AX indices can be reused when a window closes. Keep its expected
        // title/subrole in the row identity so an update cannot retarget a selection.
        id: `ax:${window.pid}:${JSON.stringify([window.index, window.title, window.subrole])}`,
        window,
        title,
        fields: [{ value: title, weight: W.title }, appContextField],
      };
    });

    return {
      app,
      normalizedName,
      appFields,
      browser,
      browserWindows,
      singleAppNamedWindow: hasSingleAppNamedWindow(app, evidence),
      directWindows,
      axWindows,
    };
  });

  return { entries };
}

/** Search apps and concrete content targets together; field weights determine their ranking. */
export function searchApplications(
  apps: AppGroup[],
  query: string,
  browserTabs: Record<string, BrowserWindow[]>,
  axWindowsByPid: Record<number, AXWindow[] | null>,
  precomputedIndex?: ApplicationSearchIndex,
): SearchResult[] {
  const compiled = compileSearchQuery(query);
  const index = precomputedIndex ?? createApplicationSearchIndex(apps, browserTabs, axWindowsByPid);
  const appResults: SearchResult[] = [];
  const appResultIds = new Set<string>();

  for (const entry of index.entries) {
    const appScore = scoreNormalizedFields(compiled, entry.appFields);
    if (appScore !== null) {
      appResults.push({ kind: "app", id: entry.app.id, app: entry.app, score: appScore });
      appResultIds.add(entry.app.id);
    }
  }

  // Concrete targets use the same ranking before and after progressive updates.
  const results: SearchResult[] = [...appResults];
  const { terms } = compiled;

  for (const entry of index.entries) {
    const { app, browser } = entry;
    const windowsWithTabMatches = new Set<string>();

    if (browser && entry.browserWindows.length > 0 && terms.length > 0) {
      const { unexplainedByApp, contentTerms } = tabTerms(terms, entry.normalizedName);
      for (const indexedWindow of entry.browserWindows) {
        for (const { tab, score } of matchingIndexedTabs(indexedWindow, unexplainedByApp, contentTerms, compiled)) {
          windowsWithTabMatches.add(indexedWindow.key);
          results.push({
            kind: "tab",
            id: `tab:${browser.id}:${indexedWindow.window.id}:${tab.id}`,
            app,
            browser,
            window: indexedWindow.window,
            tab,
            score,
          });
        }
      }
    }

    // The app row already reaches its only same-named window; tabs remain independent targets.
    if (appResultIds.has(app.id) && entry.singleAppNamedWindow) continue;
    if (terms.length === 0) continue;

    // Only replace the same window's summary; other windows may have unavailable tabs.
    for (const direct of entry.directWindows) {
      if (windowsWithTabMatches.has(direct.windowId)) continue;
      if (direct.browserWindow?.possibleDuplicateOf?.some((id) => windowsWithTabMatches.has(id))) continue;
      if (!terms.some((term) => direct.title.includes(term))) continue;
      const score = scoreNormalizedFields(compiled, direct.fields);
      if (score === null) continue;
      results.push({
        kind: "window",
        id: direct.id,
        app,
        window: direct.window,
        browser,
        browserWindow: direct.browserWindow,
        score,
      });
    }

    for (const ax of entry.axWindows) {
      if (!terms.some((term) => ax.title.includes(term))) continue;
      const score = scoreNormalizedFields(compiled, ax.fields);
      if (score !== null) {
        results.push({
          kind: "ax-window",
          id: ax.id,
          app,
          window: ax.window,
          score,
        });
      }
    }
  }

  return results.sort(compareSearchResults);
}

/** Window-title matches stay navigable even when none of their tab titles match. */
export function searchBrowserWindows(windows: BrowserWindow[], appName: string, query: string): BrowserSearchResult[] {
  const compiled = compileSearchQuery(query);
  const { terms } = compiled;
  if (terms.length === 0) return [];
  const normalizedApp = normalizeSearchText(appName);
  const appContextField: SearchField = { value: normalizedApp, weight: W.context };
  const { unexplainedByApp, contentTerms } = tabTerms(terms, normalizedApp);

  const results: BrowserSearchResult[] = [];
  for (const window of windows) {
    const indexed = indexBrowserWindow(window, appContextField);
    const tabs = matchingIndexedTabs(indexed, unexplainedByApp, contentTerms, compiled);
    if (tabs.length > 0) {
      results.push(...tabs.map(({ tab, score }) => ({ kind: "tab" as const, window, tab, score })));
      continue;
    }
    if (!terms.some((term) => indexed.title.includes(term))) continue;
    const score = scoreNormalizedFields(compiled, indexed.windowFields);
    if (score !== null) results.push({ kind: "window", window, score });
  }
  return results.sort((a, b) => b.score - a.score);
}
