import { getPreferenceValues, LocalStorage, showToast, Toast } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { getAutoSearchResults, getSearchHistory, getStaticResult } from "./handleResults";
import { HISTORY_KEY, NaverSearchPreferences, SearchResult, SearchType, SearchTypeDict } from "./types";

function isAbortError(error: unknown, signal: AbortSignal): boolean {
  return signal.aborted || (error instanceof Error && error.name === "AbortError");
}

export function useSearch(searchType: SearchType = "GENERAL") {
  const { rememberSearchHistory } = getPreferenceValues<NaverSearchPreferences>();
  const [isLoading, setIsLoading] = useState(true);
  const [history, setHistory] = useState<SearchResult[]>([]);
  const [staticResults, setStaticResults] = useState<SearchResult[]>([]);
  const [historyResults, setHistoryResults] = useState<SearchResult[]>([]);
  const [autoResults, setAutoResults] = useState<SearchResult[]>([]);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchText, setSearchText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const cancelRef = useRef<AbortController | null>(null);
  const isDict = SearchTypeDict[searchType].isDict;

  useEffect(() => {
    let active = true;

    async function loadHistory() {
      const newHistory = await getSearchHistory();
      if (active) {
        setHistory(newHistory);
        setIsLoading(false);
      }
    }

    loadHistory();

    return () => {
      active = false;
      cancelRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setStaticResults(getStaticResult(searchText, searchType));
  }, [searchText, searchType]);

  useEffect(() => {
    const lowerSearchText = searchText.trim().toLowerCase();
    setHistoryResults(
      history.filter(
        (item) =>
          item.query.toLowerCase().includes(lowerSearchText) ||
          (item.reading?.toLowerCase().includes(lowerSearchText) ?? false) ||
          (item.meaning?.toLowerCase().includes(lowerSearchText) ?? false),
      ),
    );
  }, [searchText, history]);

  useEffect(() => {
    const trimmed = searchText.trim();
    cancelRef.current?.abort();

    if (!trimmed) {
      cancelRef.current = null;
      setAutoResults([]);
      setError(null);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    cancelRef.current = controller;

    async function fetchQuery() {
      try {
        setError(null);
        setIsLoading(true);
        const autoSearchResult = await getAutoSearchResults(trimmed, searchType, controller.signal);
        if (!controller.signal.aborted) {
          setAutoResults(autoSearchResult);
          setError(null);
          setIsLoading(false);
        }
      } catch (err) {
        if (isAbortError(err, controller.signal)) {
          return;
        }

        const message = err instanceof Error ? err.message : String(err);
        console.error("Search error", err);
        setAutoResults([]);
        setError(message);
        setIsLoading(false);
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not perform search",
          message,
        });
      }
    }

    fetchQuery();

    return () => {
      controller.abort();
    };
  }, [searchText, searchType, retryCount]);

  useEffect(() => {
    const combinedResults = isDict
      ? [...autoResults, ...staticResults, ...historyResults]
      : [...staticResults, ...historyResults, ...autoResults];
    const filteredResults = combinedResults.filter(
      (value, index, self) => index === self.findIndex((t) => t.id === value.id),
    );

    setResults(filteredResults);
  }, [isDict, staticResults, historyResults, autoResults]);

  async function addHistory(result: SearchResult) {
    const newHistory = [...history];

    if (newHistory.some((item) => item.query === result.query && item.url === result.url)) {
      return;
    }

    newHistory.unshift({
      ...result,
      isHistory: true,
    });

    setHistory(newHistory);

    if (rememberSearchHistory) {
      await LocalStorage.setItem(HISTORY_KEY, JSON.stringify(newHistory));
    }
  }

  async function deleteAllHistory() {
    await LocalStorage.removeItem(HISTORY_KEY);

    setHistory([]);
    await showToast({
      style: Toast.Style.Success,
      title: "Cleared search history",
    });
  }

  async function deleteHistoryItem(result: SearchResult) {
    const newHistory = [...history];
    const index = newHistory.findIndex((item) => item.query === result.query && item.url === result.url);
    const fallbackIndex = index >= 0 ? index : newHistory.findIndex((item) => item.query === result.query);

    if (fallbackIndex < 0) {
      return;
    }

    newHistory.splice(fallbackIndex, 1);

    await LocalStorage.setItem(HISTORY_KEY, JSON.stringify(newHistory));

    setHistory(newHistory);
    await showToast({
      style: Toast.Style.Success,
      title: "Removed from history",
    });
  }

  function search(query: string) {
    setSearchText(query);
  }

  function retry() {
    setRetryCount((count) => count + 1);
  }

  return {
    isLoading,
    error,
    retry,
    results,
    autoResults,
    staticResults,
    historyResults,
    searchText,
    search,
    history,
    addHistory,
    deleteAllHistory,
    deleteHistoryItem,
  };
}
