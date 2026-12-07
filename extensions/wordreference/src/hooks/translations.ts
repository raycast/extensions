import { useRef, useState } from "react";
import { useCachedPromise } from "@raycast/utils";
import { useMigratedCachedState } from "./migrateCachedState";
import { Alert, Color, Icon, Toast, confirmAlert, showToast } from "@raycast/api";
import { WordReferenceErrorResponse, fetchWordReferenceText, getWordReferenceAutocompleteUrl } from "../wordreference";
import { SearchTranslation, parseSearchTranslations } from "../search";

export function useSearchTranslations({
  initialSearch = "",
  translationKey,
}: {
  initialSearch?: string;
  translationKey: string;
}) {
  const [searchText, setSearchText] = useState(initialSearch);

  const query = searchText.trim();
  const abortable = useRef<AbortController>(null);
  const {
    data: search,
    isLoading,
    error,
  } = useCachedPromise(
    async (dictionary: string, text: string): Promise<SearchTranslationsResult> => {
      const result = await fetchWordReferenceText(
        getWordReferenceAutocompleteUrl(dictionary, text),
        abortable.current?.signal,
      );
      const response: SearchTranslationsResponse =
        result.type === "success" ? { type: "success", data: parseSearchTranslations(result.body, text) } : result;

      return { dictionary, query: text, response };
    },
    [translationKey, query],
    { keepPreviousData: true, execute: !!query, abortable },
  );

  const [clearedQuery, setClearedQuery] = useState<string>();
  const updateSearchText = (text: string) => {
    if (!text.trim()) {
      setClearedQuery(search?.query);
    }
    setSearchText(text);
  };

  const isCurrentSearch =
    !!search &&
    search.dictionary === translationKey &&
    (search.query === query || (search.query !== clearedQuery && isSameWordBeingTyped(search.query, query)));
  const response = isCurrentSearch ? search.response : undefined;
  const data = response?.type === "success" ? response.data : [];
  const errorResponse = response?.type === "error" ? response : undefined;

  const isWaitingForResults = !!query && !response && !error;

  return {
    searchText,
    setSearchText: updateSearchText,
    data,
    isLoading: isLoading || isWaitingForResults,
    errorResponse,
  };
}

function isSameWordBeingTyped(previousQuery: string, query: string): boolean {
  const previous = previousQuery.toLowerCase();
  const current = query.toLowerCase();

  return current.startsWith(previous) || previous.startsWith(current);
}

type SearchTranslationsResponse =
  | {
      type: "success";
      data: SearchTranslation[];
    }
  | WordReferenceErrorResponse;

interface SearchTranslationsResult {
  dictionary: string;
  query: string;
  response: SearchTranslationsResponse;
}

export interface RecentSearch {
  word: string;
  sourceLangKey: string;
  targetLangKey: string;
}

export function useRecentSearches() {
  const [recentSearches, setRecentSearches] = useMigratedCachedState<RecentSearch[]>("recentSearches", []);

  const addRecentSearch = ({ word, sourceLangKey, targetLangKey }: RecentSearch) => {
    const newRecentSearches = recentSearches.filter(
      (recentSearch) =>
        recentSearch.word !== word ||
        recentSearch.sourceLangKey !== sourceLangKey ||
        recentSearch.targetLangKey !== targetLangKey,
    );
    newRecentSearches.unshift({ word, sourceLangKey, targetLangKey });
    setRecentSearches(newRecentSearches);
  };

  const removeRecentSearch = (index: number) => {
    const newRecentSearches = [...recentSearches];
    newRecentSearches.splice(index, 1);
    setRecentSearches(newRecentSearches);
    showToast({ title: "Successfully deleted", style: Toast.Style.Success });
  };

  const clearRecentSearches = async () => {
    await confirmAlert({
      title: "Clear Recent Searches",
      message: "Are you sure you want to clear all recent searches?",
      icon: { source: Icon.Trash, tintColor: Color.Red },
      primaryAction: {
        title: "Clear",
        onAction: () => {
          setRecentSearches([]);
          showToast({ title: "Successfully deleted", style: Toast.Style.Success });
        },
        style: Alert.ActionStyle.Destructive,
      },
    });
  };

  return { recentSearches, addRecentSearch, removeRecentSearch, clearRecentSearches };
}
