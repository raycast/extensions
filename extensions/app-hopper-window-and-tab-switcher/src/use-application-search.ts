import { useCachedState } from "@raycast/utils";
import { useLayoutEffect, useMemo, useState } from "react";
import { arrangeApplications, type AppListOrder } from "./app-groups";
import { buildAppWindowEvidenceMap, type AppWindowData } from "./app-window-evidence";
import { searchTerms } from "./helpers/search";
import { useListSearch } from "./helpers/use-list-search";
import { useStableResults, type ResultGroup } from "./helpers/use-stable-results";
import {
  compareSearchResults,
  createApplicationSearchIndex,
  resolveReplacementSearchResult,
  resolveSearchResult,
  searchApplications,
  type SearchResult,
} from "./search-results";
import type { AppGroup } from "./windows";

interface ApplicationSearchOptions {
  apps: AppGroup[];
  data: AppWindowData;
  isPreparing?: boolean;
  onRefresh: () => void;
}

function groupSearchResults(results: SearchResult[]): ResultGroup<SearchResult>[] {
  return [
    { id: "search:applications", title: "Applications", items: results.filter((result) => result.kind === "app") },
    { id: "search:content", title: "Tabs and Windows", items: results.filter((result) => result.kind !== "app") },
  ];
}

/** Keep ranked search and arranged app browsing attached to the exact selected target. */
export function useApplicationSearch({ apps, data, isPreparing = false, onRefresh }: ApplicationSearchOptions) {
  const { browserTabs, browserCounts, axWindowsByPid, isFromCache } = data;
  // Only the initial persisted windows can acquire new helper IDs. A live
  // desktop scan may retain those exact objects until tab enrichment arrives.
  const [cachedWindows, setCachedWindows] = useState(() => (isFromCache ? Object.values(browserTabs).flat() : []));
  useLayoutEffect(() => {
    if (!cachedWindows.length) return;
    const current = new Set(Object.values(browserTabs).flat());
    const retained = cachedWindows.filter((window) => current.has(window));
    if (retained.length !== cachedWindows.length) setCachedWindows(retained);
  }, [browserTabs, cachedWindows]);
  const search = useListSearch();
  const [listOrder, setListOrder] = useCachedState<AppListOrder>("app-list-order", "recent");
  const evidenceByAppId = useMemo(
    () => buildAppWindowEvidenceMap(apps, { browserTabs, browserCounts, axWindowsByPid, isFromCache }),
    [apps, browserTabs, browserCounts, axWindowsByPid, isFromCache],
  );
  const appGroups = useMemo<ResultGroup<SearchResult>[]>(
    () =>
      arrangeApplications(apps, listOrder, { browserTabs, browserCounts, axWindowsByPid }, evidenceByAppId).map(
        (section) => ({
          id: section.id,
          title: section.title,
          items: section.apps.map((app) => ({ kind: "app", id: app.id, app, score: 0 })),
        }),
      ),
    [apps, listOrder, browserTabs, browserCounts, axWindowsByPid, evidenceByAppId],
  );
  const searchIndex = useMemo(
    () => createApplicationSearchIndex(apps, browserTabs, axWindowsByPid, evidenceByAppId),
    [apps, browserTabs, axWindowsByPid, evidenceByAppId],
  );
  const groupsForQuery = useMemo(() => {
    let previous: { query: string; groups: ResultGroup<SearchResult>[] } | undefined;
    return (query: string) => {
      if (previous?.query === query) return previous.groups;
      const groups = searchTerms(query).length
        ? groupSearchResults(searchApplications(apps, query, browserTabs, axWindowsByPid, searchIndex))
        : appGroups;
      previous = { query, groups };
      return groups;
    };
  }, [apps, browserTabs, axWindowsByPid, searchIndex, appGroups]);
  const groups = useMemo(() => groupsForQuery(search.searchText), [groupsForQuery, search.searchText]);
  const hasQuery = searchTerms(search.searchText).length > 0;
  const matchesById = useMemo(
    () => new Map(groups.flatMap((group) => group.items.map((item) => [item.id, item]))),
    [groups],
  );
  const context = (query: string) => JSON.stringify([listOrder, query]);
  const stableResults = useStableResults(
    groups,
    context(search.searchText),
    (item) => {
      if (hasQuery) {
        const match = matchesById.get(item.id);
        if (match) return match;
        if (item.id !== search.selectedItemId) return undefined;
      }
      return resolveSearchResult(item, apps, browserTabs, axWindowsByPid, evidenceByAppId);
    },
    search.selectedItemId,
    hasQuery ? compareSearchResults : undefined,
    (item, candidates) =>
      item.kind === "tab" && cachedWindows.includes(item.window) && !isFromCache
        ? resolveReplacementSearchResult(item, candidates)
        : undefined,
    (id) => search.onSelectionChange(id ?? null),
  );

  function onSearchTextChange(value: string) {
    search.onSearchTextChange(value);
    // Retain target identities for selection recovery; search ranking stays live.
    if (isPreparing && !searchTerms(value).length) stableResults.release();
    else stableResults.hold(groupsForQuery(value), context(value));
  }

  function onSelectionChange(id: string | null) {
    search.onSelectionChange(id);
    // Raycast selects a row as soon as cached results appear, before the live order arrives.
    if (id && id !== stableResults.selectedItemId && (hasQuery || !isPreparing)) stableResults.hold();
  }

  function releaseResults() {
    stableResults.release();
    search.onSelectionChange(null);
  }

  function onArrangementChange(value: string) {
    setListOrder(value as AppListOrder);
    releaseResults();
  }

  function refresh() {
    releaseResults();
    onRefresh();
  }

  return {
    groups: stableResults.groups,
    evidenceByAppId,
    hasQuery,
    hasResults: stableResults.groups.some((group) => group.items.length > 0),
    listProps: {
      searchText: search.searchText,
      selectedItemId: stableResults.selectedItemId,
      onSearchTextChange,
      onSelectionChange,
    },
    arrangement: { value: listOrder, onChange: onArrangementChange },
    refresh,
  };
}
