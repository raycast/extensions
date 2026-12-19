import { getPreferenceValues } from "@raycast/api";
import { getSearchRow, normalizeNavigationUrl } from "./resultUtils";
import { SearchResult, SuggestResponse } from "./types";

const LANGUAGE_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const CACHE_LIMIT = 50;
const suggestionCache = new Map<string, SearchResult[]>();
let systemLocale: string | undefined;

function getSuggestionLanguage(): string {
  const { suggestionLanguage } = getPreferenceValues<Preferences>();
  const preferred = suggestionLanguage?.trim();
  if (preferred && LANGUAGE_TAG.test(preferred)) {
    return preferred;
  }
  systemLocale ??= Intl.DateTimeFormat().resolvedOptions().locale;
  return systemLocale;
}

export function getCachedSuggestions(searchText: string): SearchResult[] | undefined {
  return recall(cacheKey(searchText, getSuggestionLanguage()));
}

export async function getAutoSearchResults(searchText: string, signal: AbortSignal): Promise<SearchResult[]> {
  const language = getSuggestionLanguage();
  const key = cacheKey(searchText, language);
  const cached = recall(key);
  if (cached) {
    return cached;
  }

  // `oe=utf-8` makes Google answer in UTF-8; without it the body is ISO-8859-1.
  const response = await fetch(
    `https://suggestqueries.google.com/complete/search?hl=${encodeURIComponent(language)}&output=chrome&ie=utf-8&oe=utf-8&q=${encodeURIComponent(searchText)}`,
    { signal },
  );

  if (!response.ok) {
    throw new Error(`Google suggestions returned ${response.status} ${response.statusText}`);
  }

  let json: SuggestResponse;
  try {
    json = (await response.json()) as SuggestResponse;
  } catch (error) {
    throw new Error(`Failed to parse suggestions response: ${error instanceof Error ? error.message : String(error)}`);
  }

  if (!Array.isArray(json) || !Array.isArray(json[1])) {
    return [];
  }
  const results = toRows(json);
  if (json[1].every((suggestion) => typeof suggestion === "string")) {
    remember(key, results);
  }
  return results;
}

function toRows([, suggestions = [], descriptions = [], , metadata]: SuggestResponse): SearchResult[] {
  const types = metadata?.["google:suggesttype"] ?? [];
  return suggestions.flatMap((suggestion, i) => {
    if (typeof suggestion !== "string") {
      return [];
    }
    const siteUrl = types[i] === "NAVIGATION" ? normalizeNavigationUrl(suggestion) : null;
    if (siteUrl) {
      return [{ query: suggestion, description: descriptions[i] || "Open URL", url: siteUrl, isNavigation: true }];
    }
    const row = getSearchRow(suggestion);
    return row ? [row] : [];
  });
}

function cacheKey(searchText: string, language: string) {
  return `${language}\n${searchText}`;
}

function recall(key: string): SearchResult[] | undefined {
  const results = suggestionCache.get(key);
  if (results) {
    suggestionCache.delete(key);
    suggestionCache.set(key, results);
  }
  return results;
}

function remember(key: string, results: SearchResult[]) {
  suggestionCache.delete(key);
  suggestionCache.set(key, results);
  if (suggestionCache.size > CACHE_LIMIT) {
    suggestionCache.delete(suggestionCache.keys().next().value as string);
  }
}
