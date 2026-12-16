import { useCachedState } from "@raycast/utils";
import { useLayoutEffect, useMemo, useState } from "react";
import { arrangeApplications, type AppListOrder } from "./app-groups";
import { buildAppWindowEvidenceMap, type AppWindowData } from "./app-window-evidence";
import { searchTerms } from "./helpers/search";
import { applicationResults, initialSelection, type ResultGroup, type Selection } from "./application-selection";
import { createApplicationSearchIndex, searchApplications } from "./search-results";
import type { AppGroup } from "./windows";

interface ApplicationSearchOptions {
  apps: AppGroup[];
  data: AppWindowData;
  isPreparing?: boolean;
  onRefresh: () => void;
}

/** Keep ranked search and arranged app browsing attached to the exact selected target. */
export function useApplicationSearch({ apps, data, isPreparing = false, onRefresh }: ApplicationSearchOptions) {
  const { browserTabs, browserCounts, axWindowsByPid, isFromCache } = data;
  const [selection, setSelection] = useState<Selection>(() => initialSelection(data));
  const [searchText, setSearchText] = useState("");
  const [listOrder, setListOrder] = useCachedState<AppListOrder>("app-list-order", "recent");
  const evidenceByAppId = useMemo(
    () => buildAppWindowEvidenceMap(apps, { browserTabs, browserCounts, axWindowsByPid, isFromCache }),
    [apps, browserTabs, browserCounts, axWindowsByPid, isFromCache],
  );
  const appGroups = useMemo<ResultGroup[]>(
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
  const hasQuery = searchTerms(searchText).length > 0;
  const results = useMemo(
    () =>
      hasQuery
        ? { matches: searchApplications(apps, searchText, browserTabs, axWindowsByPid, searchIndex) }
        : { sections: appGroups },
    [hasQuery, apps, searchText, browserTabs, axWindowsByPid, searchIndex, appGroups],
  );
  const { groups, cached, held, target } = applicationResults(
    selection,
    { apps, data, evidence: evidenceByAppId },
    results,
  );
  useLayoutEffect(() => {
    if (cached !== selection.cached || held !== selection.held || target?.id !== selection.target?.id) {
      setSelection({ cached, held, target });
    }
  }, [cached, held, target, selection]);

  function onSearchTextChange(value: string) {
    setSearchText(value);
    const holdOrder = !isPreparing && !searchTerms(value).length;
    setSelection({ cached, held: holdOrder ? appGroups : undefined });
  }

  function onSelectionChange(id: string | null) {
    if ((id ?? undefined) === target?.id) return;
    const next = id ? groups.flatMap((group) => group.items).find((item) => item.id === id) : undefined;
    // An automatic selection while loading must not freeze a cached app order.
    const keepOrder = !hasQuery && !isPreparing && next;
    setSelection({ cached, target: next, held: keepOrder ? groups : held });
  }

  function releaseResults() {
    setSelection({ cached });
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
    groups,
    evidenceByAppId,
    hasQuery,
    hasResults: groups.some((group) => group.items.length > 0),
    listProps: {
      searchText,
      selectedItemId: target?.id,
      onSearchTextChange,
      onSelectionChange,
    },
    arrangement: { value: listOrder, onChange: onArrangementChange },
    refresh,
  };
}
