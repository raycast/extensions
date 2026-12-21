import type { BrowserTab, BrowserWindow } from "./types";
import { sameBrowserProcess } from "./browser-process";
import type { GeckoBrowserId } from "./gecko-config";

function matchesTabUrl(companionUrl: string, axUrl: string): boolean {
  try {
    const full = new URL(companionUrl);
    // Firefox's unfocused address bar can omit the HTTP(S) scheme. Keep path,
    // query, fragment and any explicitly supplied scheme in the comparison.
    const omittedHttpScheme = /^https?:$/.test(full.protocol) && !/^[a-z][a-z\d+.-]*:\/\//i.test(axUrl);
    const displayed = new URL(omittedHttpScheme ? `${full.protocol}//${axUrl}` : axUrl);
    if (omittedHttpScheme && full.hostname === `www.${displayed.hostname}`) displayed.hostname = full.hostname;
    return full.href === displayed.href;
  } catch {
    return companionUrl === axUrl;
  }
}

// Zen can show just the host, or an uncommitted address on a blank tab.
// These displays are useful only after independently identifying the window.
function matchesZenAddressDisplay(url: string, address: string): boolean {
  if (url === "about:blank") return true;
  if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) return false;
  const host = new URL(url).host;
  return address === host || `www.${address}` === host;
}

/** Preserve WebExtension focus IDs. Only attach a sidebar Space to an identifiable tab. */
function reconcileZenTabs(
  window: BrowserWindow,
  sidebar: BrowserTab[],
  matchedByFocus: boolean,
): Pick<BrowserWindow, "tabs" | "urlSearchTabs"> {
  const companion = window.tabs;
  const groups = new Map<string, { extensions: BrowserTab[]; native: BrowserTab[] }>();
  for (const [source, tabs] of [
    ["extensions", companion],
    ["native", sidebar],
  ] as const) {
    for (const tab of tabs) {
      const group = groups.get(tab.title) ?? { extensions: [], native: [] };
      group[source].push(tab);
      groups.set(tab.title, group);
    }
  }

  const enriched = new Map<BrowserTab, BrowserTab>();
  const extras = new Set<BrowserTab>();
  const urlOnly = new Set<BrowserTab>();
  for (const { extensions, native } of groups.values()) {
    const remaining = new Set(extensions);
    const unpaired = new Set(native);
    function pair(tab: BrowserTab, row: BrowserTab) {
      enriched.set(tab, { ...tab, url: tab.url || row.url, workspace: row.workspace });
      remaining.delete(tab);
      unpaired.delete(row);
    }

    // Only the selected AX row carries the address field. Trust the companion's
    // full URL when both sources identify the same uniquely titled active tab.
    if (
      matchedByFocus &&
      window.activeTabUrl &&
      window.title &&
      extensions.length === 1 &&
      native.length === 1 &&
      extensions[0].title === window.title &&
      extensions[0].url === window.activeTabUrl &&
      native[0].url &&
      matchesZenAddressDisplay(window.activeTabUrl, native[0].url)
    ) {
      pair(extensions[0], native[0]);
      continue;
    }
    const sameUrl = (tab: BrowserTab, row: BrowserTab) => !!tab.url && !!row.url && matchesTabUrl(tab.url, row.url);
    for (const row of native) {
      if (!row.url) continue;
      const candidates = extensions.filter((tab) => sameUrl(tab, row));
      if (candidates.length === 1 && native.filter((other) => sameUrl(candidates[0], other)).length === 1)
        pair(candidates[0], row);
    }
    const compatible = (tab: BrowserTab, row: BrowserTab) => !row.url || !tab.url || sameUrl(tab, row);
    const candidates = [...remaining];
    const rows = [...unpaired];
    for (const row of rows) {
      const options = candidates.filter((tab) => compatible(tab, row));
      if (options.length === 1 && rows.filter((other) => compatible(options[0], other)).length === 1)
        pair(options[0], row);
      else if (!options.length) extras.add(row);
    }
    // A complete set of sidebar rows can represent every ambiguous tab without
    // assigning a URL to the wrong Space. Keep companion IDs for URL searches.
    const overlaps = [...unpaired].filter((row) => !extras.has(row));
    const possible = [...remaining].filter((tab) => overlaps.some((row) => compatible(tab, row)));
    if (overlaps.length >= possible.length) {
      for (const row of overlaps) extras.add(row);
      for (const tab of possible) urlOnly.add(tab);
    }
  }
  const urlSearchTabs = companion.filter((tab) => urlOnly.has(tab) && tab.url);
  return {
    tabs: [
      ...companion.filter((tab) => !urlOnly.has(tab)).map((tab) => enriched.get(tab) ?? tab),
      ...sidebar.filter((row) => extras.has(row)),
    ],
    ...(urlSearchTabs.length ? { urlSearchTabs } : {}),
  };
}

function matchesKnownTabUrls(companion: BrowserWindow, native: BrowserWindow): boolean {
  const remaining = [...companion.tabs];
  for (const tab of native.tabs.filter((tab) => tab.url)) {
    const index = remaining.findIndex(
      (candidate) => candidate.title === tab.title && matchesTabUrl(candidate.url, tab.url),
    );
    if (index === -1) return false;
    remaining.splice(index, 1);
  }
  return true;
}

function tabTitleSignature(window: BrowserWindow): string {
  return JSON.stringify(window.tabs.map((tab) => tab.title).sort());
}

function companionActiveTabUrl(window: BrowserWindow): string | undefined {
  if (window.activeTabUrl) return window.activeTabUrl;
  // Older companions identify the active title, but duplicate titles do not identify its URL.
  const tabs = window.tabs.filter((tab) => tab.title === window.title);
  return tabs.length === 1 ? tabs[0].url || undefined : undefined;
}

function isCandidate(companion: BrowserWindow, native: BrowserWindow, singleWindow: boolean): boolean {
  if (
    companion.browserProcess &&
    native.browserProcess &&
    !sameBrowserProcess(companion.browserProcess, native.browserProcess)
  )
    return false;
  if (native.tabListUnavailable) {
    const activeUrl = companionActiveTabUrl(companion);
    if (native.activeTabUrl && activeUrl) return matchesTabUrl(activeUrl, native.activeTabUrl);
    return singleWindow || (native.title === companion.title && companion.title !== "");
  }
  return tabTitleSignature(native) === tabTitleSignature(companion) && matchesKnownTabUrls(companion, native);
}

function uniqueMatch(matches: BrowserWindow[], candidates: BrowserWindow[][]): BrowserWindow | undefined {
  if (matches.length !== 1) return undefined;
  const native = matches[0];
  const claimants = candidates.filter((list) => list.includes(native));
  return claimants.length === 1 ? native : undefined;
}

function isEmptyZenWindowPair(companion: BrowserWindow, native: BrowserWindow): boolean {
  // Zen omits its internal placeholder tab from the companion and exposes only the app title through AX.
  return (
    companion.tabs.length === 0 &&
    companion.title === "" &&
    !companion.activeTabUrl &&
    native.title === "Zen Browser" &&
    native.tabListUnavailable === true &&
    native.tabs.length === 0 &&
    (!native.activeTabUrl || native.activeTabUrl === "about:blank") &&
    sameBrowserProcess(companion.browserProcess, native.browserProcess)
  );
}

/** Companion IDs identify profiles/tabs; native Space metadata requires a unique match on both sides. */
export function reconcileFirefoxWindows(
  companion: BrowserWindow[],
  native: BrowserWindow[],
  nativeWindowCount: number,
  browserId: GeckoBrowserId = "firefox",
  {
    verifiedFocus,
    spaceTabs,
  }: {
    verifiedFocus?: ReadonlySet<string>;
    spaceTabs?: ReadonlyMap<string, BrowserTab[]>;
  } = {},
): BrowserWindow[] {
  const singleWindow = nativeWindowCount === 1 && native.length === 1 && companion.length === 1;
  const candidates = companion.map((window) => {
    if (!window.tabs.length || window.tabs.some((tab) => !tab.title)) return [];
    return native.filter((candidate) => isCandidate(window, candidate, singleWindow));
  });
  const covered = new Set<string>();
  const matches = new Map<number, BrowserWindow>();
  function matchUniqueWindows(lists: BrowserWindow[][]) {
    const available = lists.map((list, index) =>
      matches.has(index) ? [] : list.filter((window) => !covered.has(window.id)),
    );
    available.forEach((list, index) => {
      const match = uniqueMatch(list, available);
      if (!match) return;
      matches.set(index, match);
      covered.add(match.id);
    });
  }
  // Only focus verified across this native scan can outrank content evidence.
  matchUniqueWindows(
    companion.map((window) =>
      verifiedFocus?.has(window.id) && window.isLastFocused
        ? native.filter(
            (candidate) =>
              candidate.isLastFocused && sameBrowserProcess(window.browserProcess, candidate.browserProcess),
          )
        : [],
    ),
  );
  // A later content match cannot establish that the active AX row belongs to
  // the companion's focused window, even if its own focus revision was stable.
  const matchedByFocus = new Set([...matches.keys()].map((index) => companion[index].id));
  // Positive tab/URL evidence takes precedence over an unreadable window's title-only possibility.
  matchUniqueWindows(
    candidates.map((list, index) =>
      list.filter(
        (window) => !window.tabListUnavailable || (window.activeTabUrl && companionActiveTabUrl(companion[index])),
      ),
    ),
  );
  // Strong matches claim their native windows first, narrowing the remaining title-only possibilities.
  matchUniqueWindows(candidates);
  // Once all other windows are accounted for, the two inventories may contain the same set of empty Zen windows.
  if (
    browserId === "zen" &&
    nativeWindowCount === native.length &&
    companion.length === native.length &&
    matches.size < native.length
  ) {
    const unpaired = companion.flatMap((_, index) => (matches.has(index) ? [] : [index]));
    const remaining = native.filter((window) => !covered.has(window.id));
    if (unpaired.every((index) => remaining.every((window) => isEmptyZenWindowPair(companion[index], window)))) {
      for (const window of remaining) covered.add(window.id);
      // Identical empty windows still have distinct companion IDs. Only a single pair identifies the native Space.
      if (remaining.length === 1) matches.set(unpaired[0], remaining[0]);
    }
  }
  const reconciled = companion.map((window, index) => {
    const match = matches.get(index);
    if (!match) return window;
    return { ...match, ...window, nativeWindowId: match.id, space: match.space, tabListUnavailable: false };
  });
  const unmatched = native
    .filter((window) => !covered.has(window.id))
    .map((window) => {
      const possibleDuplicateOf = companion.flatMap((candidate, index) =>
        !matches.has(index) && candidates[index].includes(window) ? [candidate.id] : [],
      );
      return possibleDuplicateOf.length ? { ...window, possibleDuplicateOf } : window;
    });
  const windows = [...reconciled, ...unmatched];
  if (!spaceTabs?.size) return windows;
  return windows.map((window) => {
    const tabs = spaceTabs.get(window.nativeWindowId ?? window.id);
    if (!tabs || window.tabs.some((tab) => tab.workspace)) return window;
    if (!window.nativeWindowId) return { ...window, tabs, tabListUnavailable: false };
    return { ...window, ...reconcileZenTabs(window, tabs, matchedByFocus.has(window.id)), tabListUnavailable: false };
  });
}
