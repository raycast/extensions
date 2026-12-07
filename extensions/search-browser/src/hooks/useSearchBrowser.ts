import { useCallback, useEffect, useMemo, useState } from "react";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { getOpenTabsWithFallback, isSearchBrowserInstalled } from "../lib/browser";
import {
  readBookmarks,
  readBrowserSettings,
  readHistory,
  readLocalBrowserSnapshot,
  readTabsLocalSnapshot,
} from "../lib/data";
import { BookmarkItem, BrowserSettingsSnapshot, HistoryEntry, PinnedTab, SearchTab } from "../lib/types";

function combineErrors(first: Error | null | undefined, second: Error | null | undefined): Error | null {
  const messages = [first?.message, second?.message].filter((m): m is string => Boolean(m && m.trim()));
  if (messages.length === 0) return null;
  return new Error(messages.join(" · "));
}

async function fetchLiveTabsWithTimestamp() {
  const fetchedAt = Date.now();
  const result = await getOpenTabsWithFallback();
  const tabs = result.tabs.map((tab) => (tab.source === "live" ? { ...tab, snapshotFetchedAt: fetchedAt } : tab));
  return { ...result, tabs, fetchedAt };
}

function useOptimisticClosedTabs(liveTabs: SearchTab[] | undefined, fetchedAt: number | undefined) {
  // Maps tabId -> timestamp when close completed (Infinity while close is still in flight).
  // Evaluated directly during render (closedAt >= fetchedAt) so there is zero one-frame flicker
  // when a fresh refresh resolves; stale entries are pruned lazily in the effect below.
  const [closedTabs, setClosedTabs] = useState<Map<string, number>>(() => new Map());

  useEffect(() => {
    if (fetchedAt === undefined) return;
    setClosedTabs((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Map(prev);
      for (const [id, closedAt] of prev) {
        if (fetchedAt > closedAt) {
          next.delete(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [fetchedAt]);

  const markTabClosed = useCallback((tabId: string) => {
    setClosedTabs((prev) => {
      const next = new Map(prev);
      next.set(tabId, Number.POSITIVE_INFINITY);
      return next;
    });
  }, []);

  const confirmTabClosed = useCallback((tabId: string) => {
    const completedAt = Date.now();
    setClosedTabs((prev) => {
      if (!prev.has(tabId)) return prev;
      const next = new Map(prev);
      next.set(tabId, completedAt);
      return next;
    });
  }, []);

  const restoreTab = useCallback((tabId: string) => {
    setClosedTabs((prev) => {
      if (!prev.has(tabId)) return prev;
      const next = new Map(prev);
      next.delete(tabId);
      return next;
    });
  }, []);

  const visibleTabs = useMemo(() => {
    const base = liveTabs ?? [];
    if (closedTabs.size === 0) return base;
    return base.filter((tab) => {
      const closedAt = closedTabs.get(tab.id);
      if (closedAt === undefined) return true;
      return fetchedAt !== undefined && fetchedAt > closedAt;
    });
  }, [liveTabs, closedTabs, fetchedAt]);

  return { visibleTabs, markTabClosed, confirmTabClosed, restoreTab };
}

export function usePinnedSpaceLookup(pins: PinnedTab[] | undefined) {
  return useMemo(() => {
    const spacesWithPins = new Set<string>();
    let hasSharedPins = false;
    for (const pin of pins ?? []) {
      if (pin.spaceName === "Shared") {
        hasSharedPins = true;
      } else {
        spacesWithPins.add(pin.spaceName);
      }
    }
    return (spaceName: string) => hasSharedPins || spacesWithPins.has(spaceName);
  }, [pins]);
}

export function useSearchInstalled() {
  return useCachedPromise(isSearchBrowserInstalled, [], {
    keepPreviousData: true,
  });
}

export function useOpenTabs() {
  const [localSnapshot, setLocalSnapshot] = useState(() => readTabsLocalSnapshot());
  const {
    data: liveData,
    error: liveError,
    isLoading,
    revalidate: revalidateLive,
  } = usePromise(fetchLiveTabsWithTimestamp, []);

  const { visibleTabs, markTabClosed, confirmTabClosed, restoreTab } = useOptimisticClosedTabs(
    liveData?.tabs,
    liveData?.fetchedAt
  );

  const revalidate = useCallback(() => {
    setLocalSnapshot(readTabsLocalSnapshot());
    void revalidateLive();
  }, [revalidateLive]);

  const revalidateLiveTabs = useCallback(() => {
    void revalidateLive();
  }, [revalidateLive]);

  return {
    data: {
      tabs: visibleTabs,
      isRunning: liveData?.isRunning ?? true,
      permissionDenied: liveData?.permissionDenied ?? false,
      spaces: localSnapshot.spaces,
      pins: localSnapshot.pins,
      remoteDevices: localSnapshot.remoteDevices,
      settings: localSnapshot.settings,
    },
    error: combineErrors(localSnapshot.error, liveError),
    isLoading,
    revalidate,
    revalidateLiveTabs,
    markTabClosed,
    confirmTabClosed,
    restoreTab,
  };
}

function loadBookmarksState(): {
  data: { bookmarks: BookmarkItem[]; settings: BrowserSettingsSnapshot | null };
  error: Error | null;
} {
  try {
    const bookmarks = readBookmarks();
    const settings = readBrowserSettings();
    return { data: { bookmarks, settings }, error: null };
  } catch (err) {
    return {
      data: { bookmarks: [], settings: null },
      error: err instanceof Error ? err : new Error(String(err)),
    };
  }
}

export function useBookmarks() {
  const [state, setState] = useState(loadBookmarksState);

  const revalidate = useCallback(() => {
    setState(loadBookmarksState());
  }, []);

  return { data: state.data, error: state.error, isLoading: false, revalidate };
}

function loadHistoryState(): {
  data: { history: HistoryEntry[]; settings: BrowserSettingsSnapshot | null };
  error: Error | null;
} {
  try {
    const history = readHistory();
    const settings = readBrowserSettings();
    return { data: { history, settings }, error: null };
  } catch (err) {
    return {
      data: { history: [], settings: null },
      error: err instanceof Error ? err : new Error(String(err)),
    };
  }
}

export function useHistory() {
  const [state, setState] = useState(loadHistoryState);

  const revalidate = useCallback(() => {
    setState(loadHistoryState());
  }, []);

  return { data: state.data, error: state.error, isLoading: false, revalidate };
}

export function useUnifiedSearchData() {
  const [localSnapshot, setLocalSnapshot] = useState(() => readLocalBrowserSnapshot());
  const {
    data: liveData,
    error: liveError,
    isLoading,
    revalidate: revalidateLive,
  } = usePromise(fetchLiveTabsWithTimestamp, []);

  const { visibleTabs, markTabClosed, confirmTabClosed, restoreTab } = useOptimisticClosedTabs(
    liveData?.tabs,
    liveData?.fetchedAt
  );

  const revalidate = useCallback(() => {
    setLocalSnapshot(readLocalBrowserSnapshot());
    void revalidateLive();
  }, [revalidateLive]);

  const revalidateLiveTabs = useCallback(() => {
    void revalidateLive();
  }, [revalidateLive]);

  return {
    data: {
      tabs: visibleTabs,
      isRunning: liveData?.isRunning ?? true,
      permissionDenied: liveData?.permissionDenied ?? false,
      spaces: localSnapshot.spaces,
      pins: localSnapshot.pins,
      remoteDevices: localSnapshot.remoteDevices,
      bookmarks: localSnapshot.bookmarks,
      history: localSnapshot.history,
      settings: localSnapshot.settings,
    },
    error: combineErrors(localSnapshot.error, liveError),
    isLoading,
    revalidate,
    revalidateLiveTabs,
    markTabClosed,
    confirmTabClosed,
    restoreTab,
  };
}
