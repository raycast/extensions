import { getPreferenceValues } from "@raycast/api";
import { DEFAULT_SETTINGS, TransformSettings } from "../lib/types";

export type DirectCommandAction = "preview" | "paste";

interface RawPreferences {
  directCommandAction?: DirectCommandAction;
  caseSensitiveFiltering?: boolean;
  insertUppercaseHexNumbers?: boolean;
  defaultPadString?: string;
  customLocale?: string;
  loremIpsumMinWordsPerSentence?: string;
  loremIpsumMaxWordsPerSentence?: string;
  loremIpsumMinSentencesPerParagraph?: string;
  loremIpsumMaxSentencesPerParagraph?: string;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const n = Number.parseInt(raw ?? "", 10);
  return Number.isNaN(n) || n < 1 ? fallback : n;
}

export function getDirectCommandAction(): DirectCommandAction {
  const prefs = getPreferenceValues<RawPreferences>();
  return prefs.directCommandAction === "paste" ? "paste" : "preview";
}

export function getTransformSettings(): TransformSettings {
  const prefs = getPreferenceValues<RawPreferences>();
  return {
    caseSensitiveFiltering: prefs.caseSensitiveFiltering ?? DEFAULT_SETTINGS.caseSensitiveFiltering,
    insertUppercaseHexNumbers: prefs.insertUppercaseHexNumbers ?? DEFAULT_SETTINGS.insertUppercaseHexNumbers,
    defaultPadString: prefs.defaultPadString || DEFAULT_SETTINGS.defaultPadString,
    customLocale: prefs.customLocale?.trim() || DEFAULT_SETTINGS.customLocale,
    loremIpsumMinWordsPerSentence: parsePositiveInt(
      prefs.loremIpsumMinWordsPerSentence,
      DEFAULT_SETTINGS.loremIpsumMinWordsPerSentence,
    ),
    loremIpsumMaxWordsPerSentence: parsePositiveInt(
      prefs.loremIpsumMaxWordsPerSentence,
      DEFAULT_SETTINGS.loremIpsumMaxWordsPerSentence,
    ),
    loremIpsumMinSentencesPerParagraph: parsePositiveInt(
      prefs.loremIpsumMinSentencesPerParagraph,
      DEFAULT_SETTINGS.loremIpsumMinSentencesPerParagraph,
    ),
    loremIpsumMaxSentencesPerParagraph: parsePositiveInt(
      prefs.loremIpsumMaxSentencesPerParagraph,
      DEFAULT_SETTINGS.loremIpsumMaxSentencesPerParagraph,
    ),
  };
}
