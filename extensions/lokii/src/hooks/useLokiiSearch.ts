import { useCallback, useEffect, useRef, useState } from "react";
import { showFailureToast } from "@raycast/utils";
import { createUnixSocketLokiiAdapter } from "../adapters/raycast-adapters";
import { FileTypeFilter, QuerySort } from "../lib/protocol";
import {
  RaycastSearchSession,
  SearchSessionSnapshot,
  StartLokiiOutcome,
} from "../lib/search-session";

export interface UseLokiiSearchOptions {
  initialQuery: string;
  initialSort: QuerySort;
  includeOffline: boolean;
  socketPath?: string;
}

export interface UseLokiiSearchResult {
  snapshot: SearchSessionSnapshot;
  setQuery: (nextQuery: string) => void;
  setFileType: (nextFileType: FileTypeFilter) => void;
  applySearch: (nextRawQuery: string, nextFileType?: FileTypeFilter) => void;
  setSort: (nextSort: QuerySort) => void;
  setIncludeOffline: (nextIncludeOffline: boolean) => void;
  toggleIncludeOffline: () => void;
  loadMore: () => void;
  refresh: () => void;
  startLokii: (mode: "background" | "visible") => Promise<StartLokiiOutcome>;
  removeItemByPath: (targetPath: string) => void;
}

export function useLokiiSearch(
  options: UseLokiiSearchOptions,
): UseLokiiSearchResult {
  const { initialQuery, initialSort, includeOffline, socketPath } = options;

  const latestInputRef = useRef({
    rawQuery: initialQuery,
    fileType: "all" as FileTypeFilter,
    sort: initialSort,
    includeOffline,
  });

  const sessionRef = useRef<RaycastSearchSession | null>(null);

  const [snapshot, setSnapshot] = useState<SearchSessionSnapshot>(() => ({
    rawQuery: initialQuery,
    fileType: "all",
    effectiveQuery: initialQuery.trim(),
    requestedSort: initialSort,
    includeOffline,
    isLoading: true,
    view: { kind: "checking" },
  }));

  useEffect(() => {
    const session = new RaycastSearchSession(createUnixSocketLokiiAdapter(), {
      initialQuery: latestInputRef.current.rawQuery,
      initialFileType: latestInputRef.current.fileType,
      initialSort: latestInputRef.current.sort,
      includeOffline: latestInputRef.current.includeOffline,
      socketPath,
      onSearchError: (error, context) => {
        const title =
          context === "load-more"
            ? "Failed to Load More Results"
            : "Lokii Search Failed";
        void showFailureToast(error, { title });
      },
    });

    sessionRef.current = session;
    setSnapshot(session.getSnapshot());

    const unsubscribe = session.subscribe((next) => {
      latestInputRef.current = {
        rawQuery: next.rawQuery,
        fileType: next.fileType,
        sort: next.requestedSort,
        includeOffline: next.includeOffline,
      };
      setSnapshot(next);
    });

    session.start();

    return () => {
      unsubscribe();
      session.dispose();
      if (sessionRef.current === session) {
        sessionRef.current = null;
      }
    };
  }, [socketPath]);

  const setQuery = useCallback((nextQuery: string) => {
    latestInputRef.current.rawQuery = nextQuery;
    sessionRef.current?.setQuery(nextQuery);
  }, []);

  const setFileType = useCallback((nextFileType: FileTypeFilter) => {
    latestInputRef.current.fileType = nextFileType;
    sessionRef.current?.setFileType(nextFileType);
  }, []);

  const applySearch = useCallback(
    (nextRawQuery: string, nextFileType: FileTypeFilter = "all") => {
      latestInputRef.current.rawQuery = nextRawQuery;
      latestInputRef.current.fileType = nextFileType;
      sessionRef.current?.applySearch(nextRawQuery, nextFileType);
    },
    [],
  );

  const setSort = useCallback((nextSort: QuerySort) => {
    latestInputRef.current.sort = nextSort;
    sessionRef.current?.setSort(nextSort);
  }, []);

  const setIncludeOffline = useCallback((nextIncludeOffline: boolean) => {
    latestInputRef.current.includeOffline = nextIncludeOffline;
    sessionRef.current?.setIncludeOffline(nextIncludeOffline);
  }, []);

  const toggleIncludeOffline = useCallback(() => {
    sessionRef.current?.toggleIncludeOffline();
  }, []);

  const loadMore = useCallback(() => {
    sessionRef.current?.loadMore();
  }, []);

  const refresh = useCallback(() => {
    sessionRef.current?.refresh();
  }, []);

  const startLokii = useCallback(
    (mode: "background" | "visible"): Promise<StartLokiiOutcome> => {
      if (!sessionRef.current) {
        return Promise.resolve({
          ok: false,
          reason: "error",
          message: "Search session is unavailable.",
        });
      }
      return sessionRef.current.startLokii(mode);
    },
    [],
  );

  const removeItemByPath = useCallback((targetPath: string) => {
    sessionRef.current?.removeItemByPath(targetPath);
  }, []);

  return {
    snapshot,
    setQuery,
    setFileType,
    applySearch,
    setSort,
    setIncludeOffline,
    toggleIncludeOffline,
    loadMore,
    refresh,
    startLokii,
    removeItemByPath,
  };
}
