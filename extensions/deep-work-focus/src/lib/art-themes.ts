import type { Art, ArtIntervalSec } from "./types.ts";

export const ART_THEMES: { title: string; value: string }[] = [
  { title: "Default Mix", value: "" },
  { title: "Impressionism", value: "Impressionism" },
  { title: "Japanese Woodblock Prints", value: "Japanese woodblock prints" },
  { title: "Landscapes", value: "landscape" },
  { title: "Portraits", value: "portrait" },
  { title: "Venetian Architecture", value: "Venetian architecture" },
  { title: "Abstract / Minimalist", value: "abstract minimalist" },
];

export const CUSTOM_THEME_VALUE = "__custom__";
export const PREFS_THEME_VALUE = "__prefs__";

export const ART_INTERVALS: { title: string; value: ArtIntervalSec }[] = [
  { title: "1 Minute", value: 60 },
  { title: "3 Minutes", value: 180 },
  { title: "5 Minutes", value: 300 },
  { title: "10 Minutes", value: 600 },
];

export function themeChoiceFor(theme: string): string {
  const t = theme.trim();
  if (ART_THEMES.some((x) => x.value.toLowerCase() === t.toLowerCase())) {
    return ART_THEMES.find((x) => x.value.toLowerCase() === t.toLowerCase())!.value;
  }
  return CUSTOM_THEME_VALUE;
}

export function resolveTheme(choice: string, custom: string): string {
  return (choice === CUSTOM_THEME_VALUE ? custom : choice).trim().slice(0, 120);
}

export function normalizeArt(art: Partial<Art> & Omit<Art, "theme">): Art {
  return { ...art, theme: art.theme ?? "" };
}
