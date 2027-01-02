import { MAX_OUTPUT_CHARS, MAX_PAD_LENGTH } from "../../params";
import { countGraphemes, segmentGraphemes } from "../../text";
import { joinLines, splitLinesPreserveEmpty } from "../../types";

export type WidthMetric = "grapheme" | "display";

const WIDE_EMOJI_REGEX = /\p{Extended_Pictographic}/u;
const EMOJI_PRESENTATION_REGEX = /\p{Emoji_Presentation}/u;
const EMOJI_MODIFIER_REGEX = /\p{Emoji_Modifier}/u;
const ZERO_WIDTH_CODE_POINT_REGEX = /^[\p{Mn}\p{Me}\p{Cf}\p{Cc}]$/u;

function isEastAsianWideCodePoint(cp: number): boolean {
  return (
    (cp >= 0x1100 && cp <= 0x115f) ||
    cp === 0x231a ||
    cp === 0x231b ||
    cp === 0x2329 ||
    cp === 0x232a ||
    (cp >= 0x23e9 && cp <= 0x23ec) ||
    cp === 0x23f0 ||
    cp === 0x23f3 ||
    cp === 0x25fd ||
    cp === 0x25fe ||
    cp === 0x2614 ||
    cp === 0x2615 ||
    (cp >= 0x2648 && cp <= 0x2653) ||
    cp === 0x267f ||
    cp === 0x2693 ||
    cp === 0x26a1 ||
    cp === 0x26aa ||
    cp === 0x26ab ||
    cp === 0x26bd ||
    cp === 0x26be ||
    cp === 0x26c4 ||
    cp === 0x26c5 ||
    cp === 0x26ce ||
    cp === 0x26d4 ||
    cp === 0x26ea ||
    cp === 0x26f2 ||
    cp === 0x26f3 ||
    cp === 0x26f5 ||
    cp === 0x26fa ||
    cp === 0x26fd ||
    cp === 0x2705 ||
    cp === 0x270a ||
    cp === 0x270b ||
    cp === 0x2728 ||
    cp === 0x274c ||
    cp === 0x274e ||
    (cp >= 0x2753 && cp <= 0x2755) ||
    cp === 0x2757 ||
    (cp >= 0x2795 && cp <= 0x2797) ||
    cp === 0x27b0 ||
    cp === 0x27bf ||
    (cp >= 0x2e80 && cp <= 0x303e) ||
    (cp >= 0x3040 && cp <= 0x3247) ||
    (cp >= 0x3250 && cp <= 0x4dbf) ||
    (cp >= 0x4e00 && cp <= 0xa4cf) ||
    (cp >= 0xa960 && cp <= 0xa97f) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe10 && cp <= 0xfe19) ||
    (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff01 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    cp === 0x1b000 ||
    cp === 0x1b001 ||
    cp === 0x1f004 ||
    cp === 0x1f0cf ||
    (cp >= 0x1f200 && cp <= 0x1f251) ||
    (cp >= 0x20000 && cp <= 0x2fffd) ||
    (cp >= 0x30000 && cp <= 0x3fffd)
  );
}

function getGraphemeDisplayWidth(grapheme: string): number {
  const codePoints = Array.from(grapheme);
  if (codePoints.length === 0) {
    return 0;
  }

  // Regional indicator pairs (country flags)
  if (codePoints.length >= 2) {
    const first = codePoints[0].codePointAt(0) ?? 0;
    const second = codePoints[1].codePointAt(0) ?? 0;
    if (first >= 0x1f1e6 && first <= 0x1f1ff && second >= 0x1f1e6 && second <= 0x1f1ff) {
      return 2;
    }
  }

  // Keycap sequences (e.g. 1️⃣)
  if (grapheme.includes("\u20E3")) {
    return 2;
  }

  // Emoji sequences / wide emoji
  if (WIDE_EMOJI_REGEX.test(grapheme)) {
    if (grapheme.includes("\uFE0E")) {
      return 1;
    }
    if (
      EMOJI_PRESENTATION_REGEX.test(grapheme) ||
      grapheme.includes("\uFE0F") ||
      grapheme.includes("\u200D") ||
      EMOJI_MODIFIER_REGEX.test(grapheme)
    ) {
      return 2;
    }
  }

  // Purely combining / format / control grapheme clusters have zero display width
  const baseChar = codePoints.find((ch) => !ZERO_WIDTH_CODE_POINT_REGEX.test(ch));
  if (!baseChar) {
    return 0;
  }
  const baseCodePoint = baseChar.codePointAt(0) ?? 0;
  return isEastAsianWideCodePoint(baseCodePoint) ? 2 : 1;
}

export function measureDisplayWidth(text: string): number {
  let width = 0;
  for (const grapheme of segmentGraphemes(text)) {
    width += getGraphemeDisplayWidth(grapheme);
  }
  return width;
}

function measureWidth(text: string, widthMetric: WidthMetric): number {
  return widthMetric === "display" ? measureDisplayWidth(text) : countGraphemes(text);
}

function makePadGenerator(
  fillString: string,
  widthMetric: WidthMetric,
): {
  pad: string;
  byteRatio: number;
  make: (needed: number) => string;
} {
  const pad = fillString || " ";
  const padGraphemes = segmentGraphemes(pad);
  const padWidths = padGraphemes.map((g) => (widthMetric === "display" ? getGraphemeDisplayWidth(g) : 1));
  const totalPadWidth = padWidths.reduce((sum, w) => sum + w, 0);
  const safePadWidth = Math.max(1, totalPadWidth);
  const byteRatio = Math.max(1, Math.ceil(pad.length / safePadWidth));
  return {
    pad,
    byteRatio,
    make: (needed: number): string => {
      if (needed <= 0) {
        return "";
      }
      if (totalPadWidth === 0) {
        return " ".repeat(needed);
      }
      const fullRepeats = Math.floor(needed / totalPadWidth);
      let remaining = needed - fullRepeats * totalPadWidth;
      let suffix = "";
      for (let i = 0; i < padGraphemes.length && remaining > 0; i++) {
        const w = padWidths[i];
        if (w <= remaining) {
          suffix += padGraphemes[i];
          remaining -= w;
        }
      }
      if (remaining > 0) {
        suffix += " ".repeat(remaining);
      }
      return pad.repeat(fullRepeats) + suffix;
    },
  };
}

export function padLines(
  input: string,
  direction: "start" | "end",
  length: number,
  fillString: string,
  widthMetric: WidthMetric = "grapheme",
): string {
  if (!Number.isFinite(length)) {
    throw new Error("The entered pad length is not a valid number.");
  }
  if (length < 0) {
    throw new Error("Pad length cannot be negative.");
  }
  if (length > MAX_PAD_LENGTH) {
    throw new Error(`Pad length cannot exceed ${MAX_PAD_LENGTH}.`);
  }
  const lines = splitLinesPreserveEmpty(input);
  const padGen = makePadGenerator(fillString, widthMetric);
  if (Math.max(length, 0) * lines.length * padGen.byteRatio > MAX_OUTPUT_CHARS) {
    throw new Error("Result would be too large to generate.");
  }
  return joinLines(
    lines.map((line) => {
      const needed = length - measureWidth(line, widthMetric);
      if (needed <= 0) {
        return line;
      }
      const padding = padGen.make(needed);
      return direction === "start" ? `${padding}${line}` : `${line}${padding}`;
    }),
  );
}

export type PadEqualizeMode = "padStart" | "padEnd" | "equalizeLeft" | "equalizeRight" | "equalizeCenter";

export function padEqualizeLines(
  input: string,
  mode: PadEqualizeMode,
  length: number | undefined,
  fillString: string,
  widthMetric: WidthMetric = "grapheme",
): string {
  if (mode === "padStart") {
    return padLines(input, "start", length ?? Number.NaN, fillString, widthMetric);
  }
  if (mode === "padEnd") {
    return padLines(input, "end", length ?? Number.NaN, fillString, widthMetric);
  }

  const lines = splitLinesPreserveEmpty(input);
  const widths = lines.map((line) => measureWidth(line, widthMetric));
  const maxWidth = widths.reduce((max, w) => (w > max ? w : max), 0);
  if (maxWidth > MAX_PAD_LENGTH) {
    throw new Error(`Equalized line width cannot exceed ${MAX_PAD_LENGTH}.`);
  }
  const padGen = makePadGenerator(fillString, widthMetric);
  if (maxWidth * lines.length * padGen.byteRatio > MAX_OUTPUT_CHARS) {
    throw new Error("Result would be too large to generate.");
  }

  return joinLines(
    lines.map((line, i) => {
      const needed = maxWidth - widths[i];
      if (needed <= 0) {
        return line;
      }
      if (mode === "equalizeRight") {
        return `${padGen.make(needed)}${line}`;
      }
      if (mode === "equalizeCenter") {
        const leftNeeded = Math.floor(needed / 2);
        const rightNeeded = needed - leftNeeded;
        return `${padGen.make(leftNeeded)}${line}${padGen.make(rightNeeded)}`;
      }
      return `${line}${padGen.make(needed)}`;
    }),
  );
}
