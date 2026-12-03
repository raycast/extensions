import { Cache } from "@raycast/api";
import translationKeyMap from "./data/translationKeyMap.json";
import { formatTranslationMarkdown } from "./translation";
import { fetchWordReferenceText, getSearchErrorDescription, getWordReferenceUrl } from "./wordreference";

const defaultDictionary = "enfr";
const cache = new Cache();

export type Dictionary = keyof typeof translationKeyMap;

export interface CachedRecentSearch {
  word: string;
  dictionary: Dictionary;
}

export function isDictionary(value: unknown): value is Dictionary {
  return typeof value === "string" && value in translationKeyMap;
}

export function describeDictionary(dictionary: Dictionary): string {
  const { from, to } = translationKeyMap[dictionary];
  return `${from} to ${to}`;
}

export async function fetchTranslationForAI(dictionary: Dictionary, word: string): Promise<string> {
  const url = getWordReferenceUrl(dictionary, word);
  const response = await fetchWordReferenceText(url);
  if (response.type === "error") {
    throw new Error(`WordReference is unavailable: ${getSearchErrorDescription(response.status, response.statusText)}`);
  }
  const markdown = formatTranslationMarkdown(word, response);
  return `Dictionary: WordReference ${describeDictionary(dictionary)}\nSource: ${url}\n\n${markdown}`;
}

export function getPreferredDictionary(): Dictionary {
  const preferences = readCachedJson("preferences");
  if (isRecord(preferences) && isDictionary(preferences.translationKey)) {
    return preferences.translationKey;
  }
  return defaultDictionary;
}

export function getCachedRecentSearches(): CachedRecentSearch[] {
  const recentSearches = readCachedJson("recentSearches");
  if (!Array.isArray(recentSearches)) {
    return [];
  }
  return recentSearches.flatMap((search) => {
    if (!isRecord(search) || typeof search.word !== "string") {
      return [];
    }
    const dictionary = `${search.sourceLangKey}${search.targetLangKey}`;
    return isDictionary(dictionary) ? [{ word: search.word, dictionary }] : [];
  });
}

export function findDictionary(from?: string, to?: string): Dictionary | undefined {
  const preferred = getPreferredDictionary();
  const matches = (language: string | undefined, name: string) =>
    !language || language.trim().toLowerCase() === name.toLowerCase();
  const candidates = Object.entries(translationKeyMap).flatMap(([key, pair]) =>
    isDictionary(key) && matches(from, pair.from) && matches(to, pair.to) ? [key] : [],
  );
  return candidates.includes(preferred) ? preferred : candidates[0];
}

export function getSupportedPairs(): string {
  return Object.values(translationKeyMap)
    .map(({ from, to }) => `${from} to ${to}`)
    .join(", ");
}

function readCachedJson(key: string): unknown {
  const raw = cache.get(key);
  if (!raw) {
    return undefined;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
