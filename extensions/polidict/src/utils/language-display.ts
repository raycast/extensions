import { SUPPORTED_LANGUAGES } from "../types";

type LanguageLike = {
  languageCode: string;
  languageName?: string | null;
};

const supportedBaseLanguageCounts = Object.values(SUPPORTED_LANGUAGES).reduce((counts, language) => {
  const baseCode = getBaseLanguageCode(language.languageCode);
  counts.set(baseCode, (counts.get(baseCode) ?? 0) + 1);
  return counts;
}, new Map<string, number>());

function getBaseLanguageCode(code: string): string {
  return code.split("-")[0] ?? code;
}

const DISPLAY_LOCALE = "en-US";

function getDisplayLanguageCode(languageCode: string): string {
  const normalizedCode = languageCode.trim().replaceAll("_", "-");
  if (!normalizedCode) return languageCode;

  const baseCode = getBaseLanguageCode(normalizedCode);
  const hasDialectVariants = (supportedBaseLanguageCounts.get(baseCode) ?? 0) > 1;

  return hasDialectVariants ? normalizedCode : baseCode;
}

function getLocalizedDisplayName(languageCode: string): string | undefined {
  const [baseCode, regionCode] = languageCode.split("-");
  if (!baseCode) return undefined;

  const languageName = new Intl.DisplayNames([DISPLAY_LOCALE], {
    type: "language",
  }).of(baseCode);
  if (!languageName) return undefined;

  if (!regionCode) return languageName;

  const regionName = new Intl.DisplayNames([DISPLAY_LOCALE], {
    type: "region",
  }).of(regionCode);

  return regionName ? `${languageName} (${regionName})` : languageName;
}

export function getLanguageDisplayName(language: LanguageLike): string {
  const normalizedCode = language.languageCode.trim().replaceAll("_", "-");
  const displayCode = getDisplayLanguageCode(normalizedCode);
  const displayName = getLocalizedDisplayName(displayCode);

  if (displayName) return displayName;

  return language.languageName?.trim() || language.languageCode;
}
