/** Any code from the server, also one added after this version. */
export type SupportedLanguageCode = string;

export interface SupportedLanguage {
  languageCode: SupportedLanguageCode;
  languageName: string;
}

export type SupportedNativeLanguageCode = string;

export interface SupportedNativeLanguage {
  languageCode: SupportedNativeLanguageCode;
  languageName: string;
}
