import { normalizeCount } from "../../params";
import { normalizeLocale } from "../../text";
import { joinLines } from "../../types";

export const STANDARD_SEQUENCES = {
  lowercaseLetters: [
    "a",
    "b",
    "c",
    "d",
    "e",
    "f",
    "g",
    "h",
    "i",
    "j",
    "k",
    "l",
    "m",
    "n",
    "o",
    "p",
    "q",
    "r",
    "s",
    "t",
    "u",
    "v",
    "w",
    "x",
    "y",
    "z",
  ],
  uppercaseLetters: [
    "A",
    "B",
    "C",
    "D",
    "E",
    "F",
    "G",
    "H",
    "I",
    "J",
    "K",
    "L",
    "M",
    "N",
    "O",
    "P",
    "Q",
    "R",
    "S",
    "T",
    "U",
    "V",
    "W",
    "X",
    "Y",
    "Z",
  ],
  lowercaseGreek: [
    "α",
    "β",
    "γ",
    "δ",
    "ε",
    "ζ",
    "η",
    "θ",
    "ι",
    "κ",
    "λ",
    "μ",
    "ν",
    "ξ",
    "ο",
    "π",
    "ρ",
    "σ",
    "τ",
    "υ",
    "φ",
    "χ",
    "ψ",
    "ω",
  ],
  uppercaseGreek: [
    "Α",
    "Β",
    "Γ",
    "Δ",
    "Ε",
    "Ζ",
    "Η",
    "Θ",
    "Ι",
    "Κ",
    "Λ",
    "Μ",
    "Ν",
    "Ξ",
    "Ο",
    "Π",
    "Ρ",
    "Σ",
    "Τ",
    "Υ",
    "Φ",
    "Χ",
    "Ψ",
    "Ω",
  ],
  natoPhonetic: [
    "Alfa",
    "Bravo",
    "Charlie",
    "Delta",
    "Echo",
    "Foxtrot",
    "Golf",
    "Hotel",
    "India",
    "Juliett",
    "Kilo",
    "Lima",
    "Mike",
    "November",
    "Oscar",
    "Papa",
    "Quebec",
    "Romeo",
    "Sierra",
    "Tango",
    "Uniform",
    "Victor",
    "Whiskey",
    "X-ray",
    "Yankee",
    "Zulu",
  ],
} as const;

export function getDayNames(locale: string | undefined, format: "long" | "short"): string[] {
  const formatter = new Intl.DateTimeFormat(normalizeLocale(locale), { weekday: format, timeZone: "UTC" });
  // 2024-01-01 is a Monday
  return Array.from({ length: 7 }, (_, i) => formatter.format(new Date(Date.UTC(2024, 0, 1 + i))));
}

export function getMonthNames(locale: string | undefined, format: "long" | "short"): string[] {
  const formatter = new Intl.DateTimeFormat(normalizeLocale(locale), { month: format, timeZone: "UTC" });
  return Array.from({ length: 12 }, (_, i) => formatter.format(new Date(Date.UTC(2024, i, 1))));
}

export type SequenceOverflow = "wrap" | "stop" | "clamp";

export interface RepeatSequenceOptions {
  startAt?: string;
  overflow?: SequenceOverflow;
}

function resolveStartIndex(items: readonly string[], startAt: string | undefined): number {
  const trimmed = startAt?.trim() ?? "";
  if (trimmed === "") {
    return 0;
  }
  const exactIdx = items.indexOf(trimmed);
  if (exactIdx !== -1) {
    return exactIdx;
  }
  if (/^\d+$/.test(trimmed)) {
    const oneBased = Number(trimmed);
    if (!Number.isSafeInteger(oneBased) || oneBased < 1 || oneBased > items.length) {
      throw new Error(`Start position ${trimmed} is out of range (1–${items.length}).`);
    }
    return oneBased - 1;
  }
  const lower = trimmed.toLowerCase();
  const ciIdx = items.findIndex((item) => item.toLowerCase() === lower);
  if (ciIdx !== -1) {
    return ciIdx;
  }
  throw new Error(
    `Start value "${trimmed}" was not found in the selected sequence (use an item value or a 1-based index 1–${items.length}).`,
  );
}

export function repeatSequence(items: readonly string[], count: number, options: RepeatSequenceOptions = {}): string {
  if (items.length === 0) {
    throw new Error("Sequence cannot be empty.");
  }
  const n = normalizeCount(count);
  const startIndex = resolveStartIndex(items, options.startAt);
  const overflow: SequenceOverflow = options.overflow ?? "wrap";
  const out: string[] = [];

  for (let i = 0; i < n; i++) {
    const idx = startIndex + i;
    if (overflow === "stop") {
      if (idx >= items.length) {
        break;
      }
      out.push(items[idx]);
    } else if (overflow === "clamp") {
      out.push(items[Math.min(idx, items.length - 1)]);
    } else {
      out.push(items[idx % items.length]);
    }
  }
  return joinLines(out);
}
