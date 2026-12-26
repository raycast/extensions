import { getPreferenceValues } from "@raycast/api";
import { normalizeLocale } from "../lib/text";
import { DEFAULT_SETTINGS, TransformSettings } from "../lib/types";

export type DirectCommandAction = "preview" | "paste";

const MAX_LOREM_WORDS_PER_SENTENCE = 200;
const MAX_LOREM_SENTENCES_PER_PARAGRAPH = 100;

function parseClampedPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  const trimmed = raw?.trim() ?? "";
  if (!/^\d+$/.test(trimmed)) {
    return fallback;
  }
  const n = Number(trimmed);
  if (!Number.isSafeInteger(n) || n < 1) {
    return fallback;
  }
  return Math.min(n, max);
}

export function getDirectCommandAction(): DirectCommandAction {
  const prefs = getPreferenceValues<Preferences>();
  return prefs.directCommandAction === "paste" ? "paste" : "preview";
}

export function getTransformSettings(): TransformSettings {
  const prefs = getPreferenceValues<Preferences>();
  const minWords = parseClampedPositiveInt(
    prefs.loremIpsumMinWordsPerSentence,
    DEFAULT_SETTINGS.loremIpsumMinWordsPerSentence,
    MAX_LOREM_WORDS_PER_SENTENCE,
  );
  const maxWords = parseClampedPositiveInt(
    prefs.loremIpsumMaxWordsPerSentence,
    DEFAULT_SETTINGS.loremIpsumMaxWordsPerSentence,
    MAX_LOREM_WORDS_PER_SENTENCE,
  );
  const minSentences = parseClampedPositiveInt(
    prefs.loremIpsumMinSentencesPerParagraph,
    DEFAULT_SETTINGS.loremIpsumMinSentencesPerParagraph,
    MAX_LOREM_SENTENCES_PER_PARAGRAPH,
  );
  const maxSentences = parseClampedPositiveInt(
    prefs.loremIpsumMaxSentencesPerParagraph,
    DEFAULT_SETTINGS.loremIpsumMaxSentencesPerParagraph,
    MAX_LOREM_SENTENCES_PER_PARAGRAPH,
  );
  return {
    caseSensitiveFiltering: prefs.caseSensitiveFiltering ?? DEFAULT_SETTINGS.caseSensitiveFiltering,
    insertUppercaseHexNumbers: prefs.insertUppercaseHexNumbers ?? DEFAULT_SETTINGS.insertUppercaseHexNumbers,
    defaultPadString: prefs.defaultPadString || DEFAULT_SETTINGS.defaultPadString,
    customLocale: normalizeLocale(prefs.customLocale) ?? DEFAULT_SETTINGS.customLocale,
    // The lorem-ipsum library throws when min > max, so keep max at least as large as min.
    loremIpsumMinWordsPerSentence: minWords,
    loremIpsumMaxWordsPerSentence: Math.max(minWords, maxWords),
    loremIpsumMinSentencesPerParagraph: minSentences,
    loremIpsumMaxSentencesPerParagraph: Math.max(minSentences, maxSentences),
  };
}
