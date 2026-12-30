import { countGraphemes, segmentGraphemes } from "../text";
import { ExecutionResult, joinLines } from "../types";

export type InspectTextMode = "summary" | "codePoints" | "escapeInvisibles";

const MAX_CODE_POINTS_OUTPUT = 2000;

const NAMED_SPECIAL_CHARS: Readonly<Record<number, { tag: string; label: string }>> = {
  0x00: { tag: "[NUL]", label: "NULL" },
  0x07: { tag: "[BEL]", label: "Bell" },
  0x08: { tag: "[BS]", label: "Backspace" },
  0x09: { tag: "[TAB]", label: "Tab" },
  0x0a: { tag: "[LF]", label: "Line Feed" },
  0x0b: { tag: "[VT]", label: "Vertical Tab" },
  0x0c: { tag: "[FF]", label: "Form Feed" },
  0x0d: { tag: "[CR]", label: "Carriage Return" },
  0x1b: { tag: "[ESC]", label: "Escape" },
  0x7f: { tag: "[DEL]", label: "Delete" },
  0x00a0: { tag: "[NBSP]", label: "Non-Breaking Space" },
  0x00ad: { tag: "[SHY]", label: "Soft Hyphen" },
  0x200b: { tag: "[ZWSP]", label: "Zero-Width Space" },
  0x200c: { tag: "[ZWNJ]", label: "Zero-Width Non-Joiner" },
  0x200d: { tag: "[ZWJ]", label: "Zero-Width Joiner" },
  0x200e: { tag: "[LRM]", label: "Left-to-Right Mark" },
  0x200f: { tag: "[RLM]", label: "Right-to-Left Mark" },
  0x2013: { tag: "–", label: "En Dash" },
  0x2014: { tag: "—", label: "Em Dash" },
  0x2018: { tag: "‘", label: "Left Single Smart Quote" },
  0x2019: { tag: "’", label: "Right Single Smart Quote" },
  0x201c: { tag: "“", label: "Left Double Smart Quote" },
  0x201d: { tag: "”", label: "Right Double Smart Quote" },
  0x2028: { tag: "[LS]", label: "Line Separator" },
  0x2029: { tag: "[PS]", label: "Paragraph Separator" },
  0x202a: { tag: "[LRE]", label: "LTR Embedding" },
  0x202b: { tag: "[RLE]", label: "RTL Embedding" },
  0x202c: { tag: "[PDF]", label: "Pop Directional Formatting" },
  0x202d: { tag: "[LRO]", label: "LTR Override" },
  0x202e: { tag: "[RLO]", label: "RTL Override" },
  0x2060: { tag: "[WJ]", label: "Word Joiner" },
  0x2066: { tag: "[LRI]", label: "LTR Isolate" },
  0x2067: { tag: "[RLI]", label: "RTL Isolate" },
  0x2068: { tag: "[FSI]", label: "First Strong Isolate" },
  0x2069: { tag: "[PDI]", label: "Pop Directional Isolate" },
  0xfeff: { tag: "[BOM]", label: "Byte Order Mark" },
};

const HOMOGLYPH_CONFUSABLES: Readonly<Record<number, string>> = {
  // Cyrillic lookalikes
  0x0410: "Latin A",
  0x0412: "Latin B",
  0x0415: "Latin E",
  0x041a: "Latin K",
  0x041c: "Latin M",
  0x041d: "Latin H",
  0x041e: "Latin O",
  0x0420: "Latin P",
  0x0421: "Latin C",
  0x0422: "Latin T",
  0x0425: "Latin X",
  0x0430: "Latin a",
  0x0435: "Latin e",
  0x043e: "Latin o",
  0x0440: "Latin p",
  0x0441: "Latin c",
  0x0443: "Latin y",
  0x0445: "Latin x",
  // Greek lookalikes
  0x0391: "Latin A",
  0x0392: "Latin B",
  0x0395: "Latin E",
  0x0396: "Latin Z",
  0x0397: "Latin H",
  0x0399: "Latin I",
  0x039a: "Latin K",
  0x039c: "Latin M",
  0x039d: "Latin N",
  0x039f: "Latin O",
  0x03a1: "Latin P",
  0x03a4: "Latin T",
  0x03a5: "Latin Y",
  0x03a7: "Latin X",
  0x03bf: "Latin o",
};

function formatCodePoint(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
}

function isInvisibleOrBidi(cp: number): boolean {
  return (
    cp === 0x00a0 ||
    cp === 0x00ad ||
    (cp >= 0x200b && cp <= 0x200f) ||
    cp === 0x2028 ||
    cp === 0x2029 ||
    (cp >= 0x202a && cp <= 0x202e) ||
    cp === 0x2060 ||
    (cp >= 0x2066 && cp <= 0x2069) ||
    cp === 0xfeff
  );
}

function isControlChar(cp: number): boolean {
  return (cp < 0x20 && cp !== 0x09 && cp !== 0x0a && cp !== 0x0d) || (cp >= 0x7f && cp <= 0x9f);
}

function isSmartQuote(cp: number): boolean {
  return cp === 0x2018 || cp === 0x2019 || cp === 0x201c || cp === 0x201d;
}

function isDashChar(cp: number): boolean {
  return cp === 0x2013 || cp === 0x2014;
}

function detectLineEndingStyle(input: string): string {
  const crlf = (input.match(/\r\n/g) ?? []).length;
  const withoutCrlf = input.replace(/\r\n/g, "");
  const lf = (withoutCrlf.match(/\n/g) ?? []).length;
  const cr = (withoutCrlf.match(/\r/g) ?? []).length;

  const kinds = [crlf > 0 ? `CRLF (${crlf})` : "", lf > 0 ? `LF (${lf})` : "", cr > 0 ? `CR (${cr})` : ""].filter(
    Boolean,
  );
  if (kinds.length === 0) {
    return "None (single line)";
  }
  if (kinds.length > 1) {
    return `Mixed — ${kinds.join(", ")}`;
  }
  return kinds[0];
}

function utf8HexBytes(ch: string): string {
  const buf = Buffer.from(ch, "utf8");
  return Array.from(buf, (b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");
}

export interface SuspiciousLocation {
  location: string;
  label: string;
  context: string;
}

export function suspiciousLocations(input: string): SuspiciousLocation[] {
  const hasLatin = /[a-z]/i.test(input);
  const hits: SuspiciousLocation[] = [];
  const lines = input.replace(/\r\n?/g, "\n").split("\n");

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const chars = Array.from(lines[lineIndex]);
    for (let colIndex = 0; colIndex < chars.length; colIndex++) {
      const ch = chars[colIndex];
      const cp = ch.codePointAt(0) ?? 0;
      const isHomoglyph = Boolean(hasLatin && HOMOGLYPH_CONFUSABLES[cp]);
      if (!isInvisibleOrBidi(cp) && !isControlChar(cp) && !isSmartQuote(cp) && !isDashChar(cp) && !isHomoglyph) {
        continue;
      }
      const labelText = isHomoglyph
        ? `Homoglyph (${HOMOGLYPH_CONFUSABLES[cp]})`
        : (NAMED_SPECIAL_CHARS[cp]?.label ?? "Suspicious character");
      const start = Math.max(0, colIndex - 10);
      const end = Math.min(chars.length, colIndex + 11);
      const context = `${start > 0 ? "…" : ""}${chars.slice(start, colIndex).join("")}⟦${ch}⟧${chars
        .slice(colIndex + 1, end)
        .join("")}${end < chars.length ? "…" : ""}`;
      hits.push({
        location: `${lineIndex + 1}:${colIndex + 1}`,
        label: `${formatCodePoint(cp)} ${labelText}`,
        context,
      });
    }
  }
  return hits;
}

function buildSummary(input: string): ExecutionResult {
  const utf8Bytes = Buffer.byteLength(input, "utf8");
  const lines = input.length === 0 ? 0 : input.split(/\r\n|\r|\n/).length;
  const graphemes = input.length === 0 ? 0 : countGraphemes(input);
  const eol = detectLineEndingStyle(input);

  let hasLatin = false;
  const issues = new Map<string, { label: string; count: number; locations: string[] }>();

  let line = 1;
  let col = 1;
  const codePoints: Array<{ cp: number; ch: string; loc: string }> = [];

  for (const ch of input) {
    const cp = ch.codePointAt(0) ?? 0;
    const loc = `${line}:${col}`;
    if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a)) {
      hasLatin = true;
    }
    codePoints.push({ cp, ch, loc });
    if (ch === "\n") {
      line += 1;
      col = 1;
    } else if (ch === "\r") {
      col = 1;
    } else {
      col += 1;
    }
  }

  const record = (key: string, label: string, loc: string) => {
    const existing = issues.get(key);
    if (existing) {
      existing.count += 1;
      if (existing.locations.length < 5) {
        existing.locations.push(loc);
      }
    } else {
      issues.set(key, { label, count: 1, locations: [loc] });
    }
  };

  let nonAsciiCount = 0;
  for (const item of codePoints) {
    const { cp, loc } = item;
    if (cp > 0x7f) {
      nonAsciiCount += 1;
    }
    const named = NAMED_SPECIAL_CHARS[cp];
    if (isInvisibleOrBidi(cp)) {
      record(`inv:${cp}`, `${formatCodePoint(cp)} ${named?.label ?? "Invisible"}`, loc);
    } else if (isControlChar(cp)) {
      record(`ctrl:${cp}`, `${formatCodePoint(cp)} ${named?.label ?? "Control"}`, loc);
    } else if (isSmartQuote(cp)) {
      record(`quote:${cp}`, `${formatCodePoint(cp)} ${named?.label ?? "Smart Quote"}`, loc);
    } else if (isDashChar(cp)) {
      record(`dash:${cp}`, `${formatCodePoint(cp)} ${named?.label ?? "Dash"}`, loc);
    } else if (hasLatin && HOMOGLYPH_CONFUSABLES[cp]) {
      record(`homo:${cp}`, `${formatCodePoint(cp)} Homoglyph (${HOMOGLYPH_CONFUSABLES[cp]})`, loc);
    }
  }

  const out: string[] = [
    `Lines:            ${lines.toLocaleString("en-US")}`,
    `Line Endings:     ${eol}`,
    `Code Units:       ${input.length.toLocaleString("en-US")} (UTF-16)`,
    `Code Points:      ${codePoints.length.toLocaleString("en-US")}`,
    `Graphemes:        ${graphemes.toLocaleString("en-US")}`,
    `UTF-8 Bytes:      ${utf8Bytes.toLocaleString("en-US")}`,
    `Non-ASCII Chars:  ${nonAsciiCount.toLocaleString("en-US")}`,
  ];

  if (issues.size === 0) {
    out.push("", "Suspicious / Invisible Characters: None detected");
  } else {
    out.push("", "Suspicious / Invisible Characters:");
    for (const entry of issues.values()) {
      const locNote =
        entry.count > entry.locations.length ? `${entry.locations.join(", ")}, …` : entry.locations.join(", ");
      out.push(`  - ${entry.label}: ${entry.count} (at ${locNote})`);
    }
  }

  return {
    output: joinLines(out),
    message: issues.size === 0 ? "No suspicious characters found" : `${issues.size} character issue type(s) found`,
  };
}

function buildCodePointsTable(input: string): ExecutionResult {
  if (!input) {
    return { output: "", message: "Empty input" };
  }

  const chars = Array.from(input);
  const truncated = chars.length > MAX_CODE_POINTS_OUTPUT;
  const slice = truncated ? chars.slice(0, MAX_CODE_POINTS_OUTPUT) : chars;
  const rows: string[] = ["#\tChar\tCode Point\tUTF-8 Bytes\tNote"];

  for (let i = 0; i < slice.length; i++) {
    const ch = slice[i];
    const cp = ch.codePointAt(0) ?? 0;
    const named = NAMED_SPECIAL_CHARS[cp];
    let display = ch;
    let note = "";

    if (named) {
      display = named.tag;
      note = named.label;
    } else if (cp === 0x20) {
      display = "·";
      note = "Space";
    } else if (isInvisibleOrBidi(cp) || isControlChar(cp)) {
      display = `[${formatCodePoint(cp)}]`;
      note = isControlChar(cp) ? "Control" : "Invisible/Bidi";
    } else if (HOMOGLYPH_CONFUSABLES[cp]) {
      note = `Lookalike: ${HOMOGLYPH_CONFUSABLES[cp]}`;
    } else if (cp > 0x7f) {
      note = "Non-ASCII";
    }

    rows.push(`${i + 1}\t${display}\t${formatCodePoint(cp)}\t${utf8HexBytes(ch)}\t${note}`);
  }

  if (truncated) {
    rows.push(`…\t(truncated at ${MAX_CODE_POINTS_OUTPUT} of ${chars.length} code points)`);
  }

  return {
    output: joinLines(rows),
    message: `${chars.length.toLocaleString("en-US")} code point(s)`,
    warning: truncated ? `Output truncated to first ${MAX_CODE_POINTS_OUTPUT} code points` : undefined,
  };
}

function buildEscapedInvisibles(input: string): ExecutionResult {
  if (!input) {
    return { output: "", message: "Empty input" };
  }

  let escapedCount = 0;
  let result = "";

  for (const ch of segmentGraphemes(input)) {
    if (ch === "\r\n") {
      result += "[CR][LF]\n";
      escapedCount += 2;
      continue;
    }
    for (const unit of ch) {
      const cp = unit.codePointAt(0) ?? 0;
      const named = NAMED_SPECIAL_CHARS[cp];
      if (cp === 0x0a) {
        result += "[LF]\n";
        escapedCount += 1;
      } else if (cp === 0x0d) {
        result += "[CR]";
        escapedCount += 1;
      } else if (cp === 0x09) {
        result += "[TAB]";
        escapedCount += 1;
      } else if (named && (isInvisibleOrBidi(cp) || isControlChar(cp))) {
        result += named.tag;
        escapedCount += 1;
      } else if (isInvisibleOrBidi(cp) || isControlChar(cp)) {
        result += `[${formatCodePoint(cp)}]`;
        escapedCount += 1;
      } else {
        result += unit;
      }
    }
  }

  return {
    output: result,
    message: `Revealed ${escapedCount} invisible/control character(s)`,
  };
}

export function inspectText(input: string, mode: InspectTextMode): ExecutionResult {
  switch (mode) {
    case "codePoints":
      return buildCodePointsTable(input);
    case "escapeInvisibles":
      return buildEscapedInvisibles(input);
    case "summary":
    default:
      return buildSummary(input);
  }
}
