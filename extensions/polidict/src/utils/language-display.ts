type LanguageLike = {
  languageCode: string;
  languageName?: string | null;
};

/** Languages with several dialects, so their names need the region. */
const DIALECT_LANGUAGES = new Set(["en", "es", "fr", "de", "nl", "pt"]);

function getBaseLanguageCode(code: string): string {
  return code.split("-")[0] ?? code;
}

const DISPLAY_LOCALE = "en-US";

function getDisplayLanguageCode(languageCode: string): string {
  const normalizedCode = languageCode.trim().replaceAll("_", "-");
  if (!normalizedCode) return languageCode;

  const baseCode = getBaseLanguageCode(normalizedCode);
  const hasDialectVariants = DIALECT_LANGUAGES.has(baseCode) || normalizedCode === "zh-TW";

  return hasDialectVariants ? normalizedCode : baseCode;
}

function getLocalizedDisplayName(languageCode: string): string | undefined {
  const [baseCode, regionCode] = languageCode.split("-");
  if (!baseCode) return undefined;

  const languageName = new Intl.DisplayNames([DISPLAY_LOCALE], {
    type: "language",
    fallback: "none",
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
