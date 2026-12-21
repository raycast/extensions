import { getPreferenceValues } from "@raycast/api";
import {
  optionsFrom,
  RomanDateOptions,
  RomanDateError,
  Language,
  CivilDate,
  formatCivilDate as formatDate,
} from "./roman-calendar";

interface ExtensionPreferences {
  language?: Language;
  grammar?: boolean;
  macrons?: boolean;
  yearCounting?: string;
  numerals?: string;
  gregorianShift?: boolean;
}

/** Options du calculateur, lues dans les préférences de l'extension. */
export function getRomanDateOptions(overrides: Partial<RomanDateOptions> = {}): RomanDateOptions {
  return { ...optionsFrom(getPreferenceValues<ExtensionPreferences>()), ...overrides };
}

export function getLanguage(): Language {
  return getPreferenceValues<ExtensionPreferences>().language === "fr" ? "fr" : "en";
}

export function t(en: string, fr: string) {
  return getLanguage() === "fr" ? fr : en;
}

export function errorMessage(error: unknown) {
  if (error instanceof RomanDateError) return t(error.english, error.message);
  return error instanceof Error ? error.message : String(error);
}

export function formatCivilDate(date: CivilDate, weekday = false) {
  return formatDate(date, weekday, getLanguage());
}
