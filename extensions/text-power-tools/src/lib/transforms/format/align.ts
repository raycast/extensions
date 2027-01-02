import { countGraphemes } from "../../text";
import { joinLines, splitLinesPreserveEmpty } from "../../types";

function splitOutsideQuotes(text: string, separator: string, occurrence: "first" | "all"): string[] | null {
  const parts: string[] = [];
  let quote: '"' | "'" | null = null;
  let segStart = 0;
  let i = 0;

  while (i < text.length) {
    const ch = text[i];
    if (quote !== null) {
      if (ch === "\\" && i + 1 < text.length) {
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i += 1;
      continue;
    }

    if (ch === '"') {
      quote = ch;
      i += 1;
      continue;
    }
    if (ch === "'") {
      const prev = i > 0 ? text[i - 1] : "";
      const next = i + 1 < text.length ? text[i + 1] : "";
      if (!(/\w/.test(prev) && /\w/.test(next))) {
        quote = ch;
        i += 1;
        continue;
      }
    }

    if (text.startsWith(separator, i)) {
      parts.push(text.slice(segStart, i));
      i += separator.length;
      segStart = i;
      if (occurrence === "first") {
        parts.push(text.slice(segStart));
        return parts;
      }
      continue;
    }

    i += 1;
  }

  if (parts.length === 0) {
    return null;
  }
  parts.push(text.slice(segStart));
  return parts;
}

export function alignToSeparator(
  input: string,
  separator: string,
  occurrence: "first" | "all" = "first",
  padding: "padded" | "compact" = "padded",
  ignoreQuoted = false,
): string {
  if (!separator) {
    throw new Error("Separator cannot be empty.");
  }
  const lines = splitLinesPreserveEmpty(input);
  const preserveIndent = separator.trim() !== "";

  interface ParsedLine {
    raw: string;
    indent: string;
    parts: string[];
    widths: number[];
    effectiveFirstWidth: number;
  }

  const parsed: ParsedLine[] = lines.map((line) => {
    if (!line.includes(separator)) {
      return { raw: line, indent: "", parts: [], widths: [], effectiveFirstWidth: 0 };
    }
    let indent = "";
    let body = line;
    if (preserveIndent) {
      const match = /^([ \t]*)/.exec(line);
      indent = match ? match[1] : "";
      body = line.slice(indent.length);
    }
    if (!body.includes(separator)) {
      return { raw: line, indent: "", parts: [], widths: [], effectiveFirstWidth: 0 };
    }

    let rawParts: string[] | null;
    if (ignoreQuoted) {
      rawParts = splitOutsideQuotes(body, separator, occurrence);
      if (rawParts === null) {
        return { raw: line, indent: "", parts: [], widths: [], effectiveFirstWidth: 0 };
      }
    } else if (occurrence === "first") {
      const idx = body.indexOf(separator);
      rawParts = [body.slice(0, idx), body.slice(idx + separator.length)];
    } else {
      rawParts = body.split(separator);
    }

    const parts = rawParts.map((part, i) => {
      if (i === 0) {
        return part.trimEnd();
      }
      if (i === rawParts.length - 1) {
        return part.trimStart();
      }
      return part.trim();
    });

    const widths = parts.map((p) => countGraphemes(p));
    const effectiveFirstWidth = countGraphemes(indent) + widths[0];
    return { raw: line, indent, parts, widths, effectiveFirstWidth };
  });

  const maxColWidths: number[] = [];
  for (const item of parsed) {
    if (item.parts.length === 0) {
      continue;
    }
    for (let i = 0; i < item.parts.length - 1; i++) {
      const w = i === 0 ? item.effectiveFirstWidth : item.widths[i];
      if (maxColWidths.length === i) {
        maxColWidths.push(w);
      } else if (w > maxColWidths[i]) {
        maxColWidths[i] = w;
      }
    }
  }

  const usePadSpaces = padding === "padded" && preserveIndent;

  return joinLines(
    parsed.map((item) => {
      if (item.parts.length === 0) {
        return item.raw;
      }
      let out = "";
      for (let i = 0; i < item.parts.length; i++) {
        const isLast = i === item.parts.length - 1;
        if (i === 0) {
          const pad = Math.max(0, maxColWidths[0] - item.effectiveFirstWidth);
          out += `${item.indent}${item.parts[0]}${" ".repeat(pad)}`;
        } else if (isLast) {
          if (usePadSpaces) {
            out += item.parts[i] === "" ? ` ${separator}` : ` ${separator} ${item.parts[i]}`;
          } else {
            out += `${separator}${item.parts[i]}`;
          }
        } else {
          const pad = Math.max(0, maxColWidths[i] - item.widths[i]);
          if (usePadSpaces) {
            out += ` ${separator} ${item.parts[i]}${" ".repeat(pad)}`;
          } else {
            out += `${separator}${item.parts[i]}${" ".repeat(pad)}`;
          }
        }
      }
      return out;
    }),
  );
}
