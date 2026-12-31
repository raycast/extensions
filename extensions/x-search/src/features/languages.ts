export type LanguageOption = {
  value: string;
  title: string;
};

export const ANY_LANGUAGE = "";

const LANGUAGE_CODES = [
  "ar",
  "bn",
  "eu",
  "bg",
  "ca",
  "hr",
  "cs",
  "da",
  "nl",
  "en",
  "fi",
  "fr",
  "de",
  "el",
  "gu",
  "he",
  "hi",
  "hu",
  "id",
  "ga",
  "it",
  "ja",
  "kn",
  "ko",
  "mr",
  "no",
  "fa",
  "pl",
  "pt",
  "ro",
  "ru",
  "sr",
  "zh",
  "sk",
  "es",
  "sv",
  "ta",
  "th",
  "tr",
  "uk",
  "ur",
  "vi",
] as const;

export type LanguageCode = (typeof LANGUAGE_CODES)[number];

/** False for ANY_LANGUAGE, which is no language code. */
export function isLanguageCode(value: unknown): value is LanguageCode {
  return LANGUAGE_CODES.some((code) => code === value);
}

/** Returns null for ANY_LANGUAGE and for any value that is not a language code. */
export function parseLanguageCode(value: unknown): LanguageCode | null {
  return isLanguageCode(value) ? value : null;
}

const englishLanguageNames = new Intl.DisplayNames(["en"], { type: "language" });

function compareByEnglishTitle(left: LanguageOption, right: LanguageOption): number {
  return left.title.localeCompare(right.title, "en");
}

const languagesByEnglishTitle = LANGUAGE_CODES.map((code) => ({
  value: code,
  title: englishLanguageNames.of(code) ?? code,
})).sort(compareByEnglishTitle);

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  { value: ANY_LANGUAGE, title: "Any language" },
  ...languagesByEnglishTitle,
];
