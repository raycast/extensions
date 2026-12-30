import { Cache } from "@raycast/api";
import translationKeyMap from "./data/translationKeyMap.json";
import { formatTranslationMarkdown } from "./translation";
import { fetchWordReferenceText, getWordReferenceUrl } from "./wordreference";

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
  const header = `Dictionary: WordReference ${describeDictionary(dictionary)}\nSource: ${url}`;
  if (response.type === "error" && response.status === 404) {
    return `${header}\n\nWordReference has no entry for "${word}" in this dictionary.`;
  }
  if (response.type === "error") {
    throw new Error(`WordReference could not be reached: HTTP ${response.status} ${response.statusText}`.trim());
  }
  return `${header}\n\n${formatTranslationMarkdown(word, response)}`;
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

export function findDictionary(fromLanguage?: string, toLanguage?: string): Dictionary | undefined {
  const from = fromLanguage?.trim() || undefined;
  const to = toLanguage?.trim() || undefined;
  const preferred = getPreferredDictionary();
  const matches = (language: string | undefined, name: string) =>
    !language || language.toLowerCase() === name.toLowerCase();
  const candidates = Object.entries(translationKeyMap).flatMap(([key, pair]) =>
    isDictionary(key) && matches(from, pair.from) && matches(to, pair.to) ? [key] : [],
  );
  const preferredPair = translationKeyMap[preferred];
  const rank = (dictionary: Dictionary) => {
    const pair = translationKeyMap[dictionary];
    const unspecified = [from ? undefined : pair.from, to ? undefined : pair.to];
    const preferredSides = [preferredPair.from, preferredPair.to];
    if (unspecified.every((language, side) => !language || language === preferredSides[side])) {
      return 0;
    }
    if (unspecified.some((language) => language && preferredSides.includes(language))) {
      return 1;
    }
    return unspecified.includes("English") ? 2 : 3;
  };
  return [...candidates].sort((a, b) => rank(a) - rank(b))[0];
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
