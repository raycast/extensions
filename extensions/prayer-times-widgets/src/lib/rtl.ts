import type { Language } from "./types";

/** Unicode Right-to-Left Isolate (U+2067) */
export const RLI = "\u2067";

/** Unicode Pop Directional Isolate (U+2069) */
export const PDI = "\u2069";

const BIDI_CONTROL_REGEX = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

export function isRtlLanguage(language: Language): boolean {
  return language === "ar";
}

/**
 * Wraps Arabic display text in Unicode Right-to-Left Isolate (RLI ... PDI) so mixed
 * numbers, punctuation, and Arabic words render in proper RTL reading order inside
 * Raycast's host widget templates without leaking direction into neighboring UI slots.
 */
export function rtlDisplay(text: string, language: Language): string {
  if (!text || !isRtlLanguage(language)) {
    return text;
  }
  if (text.startsWith(RLI) && text.endsWith(PDI)) {
    return text;
  }
  return `${RLI}${text}${PDI}`;
}

/**
 * Removes Unicode BiDi control characters so clipboard exports remain clean plain text.
 */
export function stripBidiControls(text: string): string {
  return text.replace(BIDI_CONTROL_REGEX, "");
}

/**
 * Joins non-empty segments with `separator` and applies RTL isolation in Arabic mode.
 */
export function joinDisplayParts(
  parts: Array<string | undefined | null>,
  separator: string,
  language: Language,
): string {
  const clean = parts.map((p) => (p ? stripBidiControls(p).trim() : "")).filter((p) => p.length > 0);
  return rtlDisplay(clean.join(separator), language);
}

/**
 * Orders the two Prayer Progress gauges so the timeline flows naturally in the active reading direction:
 * - LTR (English): [Previous ("Since ..."), Next ("Until ...")] -> Left to Right
 * - RTL (Arabic):  [Next ("حتى ..."), Previous ("منذ ...")]     -> Right to Left
 */
export function orderProgressGauges<T>(previousItem: T | null, nextItem: T, language: Language): T[] {
  if (!previousItem) {
    return [nextItem];
  }
  return isRtlLanguage(language) ? [nextItem, previousItem] : [previousItem, nextItem];
}
