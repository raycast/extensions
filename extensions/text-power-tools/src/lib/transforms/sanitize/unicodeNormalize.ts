import { segmentGraphemes } from "../../text";
import { joinLines, splitLinesPreserveEmpty } from "../../types";

export type UnicodeNormalizeForm = "nfc" | "nfd" | "nfkc" | "nfkd";
export type UnicodeNormalizeReport = "transformed" | "changedOnly";

export interface UnicodeNormalizeOptions {
  normalizePersian?: boolean;
}

function applyUnicodeNormalization(
  text: string,
  normalizedForm: "NFC" | "NFD" | "NFKC" | "NFKD",
  normalizePersian: boolean,
): string {
  const normalized = text.normalize(normalizedForm);
  if (!normalizePersian) {
    return normalized;
  }
  return normalized.replace(/\u064A/g, "\u06CC").replace(/\u0643/g, "\u06A9");
}

function formatCodePoints(text: string): string {
  return Array.from(text, (ch) => {
    const codePoint = ch.codePointAt(0) ?? 0;
    return `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;
  }).join(" ");
}

export function formatUnicodeNormalizationChanges(
  input: string,
  form: UnicodeNormalizeForm,
  options: UnicodeNormalizeOptions = {},
): { output: string; changeCount: number } {
  const normalizedForm = form.toUpperCase() as "NFC" | "NFD" | "NFKC" | "NFKD";
  const normalizePersian = options.normalizePersian === true;
  const changes: string[] = [];

  for (const line of splitLinesPreserveEmpty(input)) {
    for (const grapheme of segmentGraphemes(line)) {
      const normalized = applyUnicodeNormalization(grapheme, normalizedForm, normalizePersian);
      if (normalized !== grapheme) {
        changes.push(`${formatCodePoints(grapheme)} -> ${formatCodePoints(normalized)}`);
      }
    }
  }

  return {
    output: joinLines(changes),
    changeCount: changes.length,
  };
}

export function unicodeNormalizeLines(
  input: string,
  form: UnicodeNormalizeForm,
  options: UnicodeNormalizeOptions = {},
): string {
  const normalizedForm = form.toUpperCase() as "NFC" | "NFD" | "NFKC" | "NFKD";
  const normalizePersian = options.normalizePersian === true;
  return joinLines(
    splitLinesPreserveEmpty(input).map((line) => applyUnicodeNormalization(line, normalizedForm, normalizePersian)),
  );
}
