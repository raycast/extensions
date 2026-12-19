import { logger } from "@chrismessina/raycast-logger";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getAutoSearchResults, getCachedSuggestions } from "./handleResults";
import {
  addToHistory,
  clearHistory,
  isHistoryEnabled,
  prependToHistory,
  readHistory,
  removeFromHistory,
  withoutUrl,
} from "./history";
import { getSearchRow } from "./resultUtils";
import { showErrorToast } from "./showErrorToast";
import { SearchMode, SearchResult } from "./types";

const log = logger.child("[Search]");

const SUGGEST_DELAY_MS = 200;

interface Suggestions {
  query: string;
  results: SearchResult[];
}

export function useSearch(initialQuery = "") {
  const [isHistoryLoading, setIsHistoryLoading] = useState(true);
  const [history, setHistory] = useState<SearchResult[]>([]);
  const [searchText, setSearchText] = useState(initialQuery);
  const [suggestions, setSuggestions] = useState<Suggestions>({ query: "", results: [] });
  const latestInputRef = useRef(initialQuery);

  useEffect(() => {
    readHistory()
      .then(setHistory)
      .catch((error) => showErrorToast("Could not load history", error))
      .finally(() => setIsHistoryLoading(false));
  }, []);

  useEffect(() => {
    if (!searchText.trim()) {
      setSuggestions((previous) => (previous.query === searchText ? previous : { query: searchText, results: [] }));
      return;
    }

    const cached = getCachedSuggestions(searchText);
    if (cached) {
      setSuggestions((previous) =>
        previous.query === searchText && previous.results === cached
          ? previous
          : { query: searchText, results: cached },
      );
      return;
    }

    const controller = new AbortController();
    const isStale = () => latestInputRef.current !== searchText;
    const isSuperseded = () => controller.signal.aborted || isStale();

    const timer = setTimeout(async () => {
      try {
        log.debug("fetch start", { searchText });
        const results = await getAutoSearchResults(searchText, controller.signal);
        if (isSuperseded()) {
          log.debug("fetch discarded", { searchText });
          return;
        }
        log.debug("fetch done", { searchText, suggestions: results.length });
        setSuggestions({ query: searchText, results });
      } catch (error) {
        // Depending on when the abort lands, fetch rejects with an AbortError or a body-stream error.
        if (isSuperseded()) {
          log.debug("fetch discarded", { searchText });
          return;
        }
        setSuggestions({ query: searchText, results: [] });
        console.error("Search error", error);
        await showErrorToast("Could not load suggestions", error);
      }
    }, SUGGEST_DELAY_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchText]);

  const searchRow = useMemo(() => getSearchRow(searchText), [searchText]);

  const results = useMemo(() => {
    const lowerSearchText = searchText.trim().toLowerCase();
    const matchingHistory = history.filter((item) => item.query.toLowerCase().includes(lowerSearchText));
    return mergeByUrl(searchRow ? [searchRow] : [], matchingHistory, suggestions.results);
  }, [searchText, searchRow, history, suggestions.results]);

  const search = useCallback((query: string) => {
    latestInputRef.current = query;
    setSearchText(query);
  }, []);

  const recordSearch = useCallback(async (result: SearchResult, mode: SearchMode) => {
    if (isHistoryEnabled()) {
      await addToHistory(result, mode);
      setHistory(await readHistory());
    } else {
      setHistory((previous) => prependToHistory(previous, result, mode));
    }
  }, []);

  const removeHistoryItem = useCallback(async (result: SearchResult) => {
    if (isHistoryEnabled()) {
      await removeFromHistory(result.url);
      setHistory(await readHistory());
    } else {
      setHistory((previous) => withoutUrl(previous, result.url));
    }
  }, []);

  const clearAllHistory = useCallback(async () => {
    // Clears the saved history even while it is turned off, so it cannot reappear when it is turned back on.
    await clearHistory();
    setHistory([]);
  }, []);

  const isSuggestLoading = searchText.trim() !== "" && suggestions.query !== searchText;

  return {
    isLoading: isHistoryLoading || isSuggestLoading,
    results,
    currentSearchUrl: searchRow?.url,
    searchText,
    search,
    recordSearch,
    removeHistoryItem,
    clearAllHistory,
  };
}

/** A history entry takes over the row of a matching search so that row keeps its Remove from History action. */
function mergeByUrl(...groups: SearchResult[][]): SearchResult[] {
  const byUrl = new Map<string, SearchResult>();
  for (const result of groups.flat()) {
    const existing = byUrl.get(result.url);
    if (!existing || (result.isHistory && !existing.isHistory)) {
      byUrl.set(result.url, result);
    }
  }
  return [...byUrl.values()];
}
