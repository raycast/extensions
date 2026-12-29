import { getPreferenceValues } from "@raycast/api";

export type UILanguage = "en" | "zh";

export function getUILanguage(): UILanguage {
  try {
    const prefs = getPreferenceValues<{ language?: string }>();
    return prefs.language === "zh" ? "zh" : "en";
  } catch {
    return "en";
  }
}

export function isZh(): boolean {
  return getUILanguage() === "zh";
}

/** Return English text by default, or Chinese when user selected Chinese in preferences. */
export function tr(en: string, zh: string): string {
  return isZh() ? zh : en;
}
