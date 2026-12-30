export interface ToolSuggestion {
  commandId: string;
  reason: string;
}

const CSS_COLOR_FUNCTION_REGEX = /^(?:rgba?|hsla?)\(\s*[^)]+\s*\)$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const SUSPECT_INVISIBLE_REGEX = /[\u200B\uFEFF\u00AD\u00A0\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
const PERSIAN_SPECIFIC_REGEX = /[\u067E\u0686\u0698\u06AF\u06A9\u06CC\u200C]/;
const ARABIC_SCRIPT_REGEX = /[\u0600-\u06FF]/;
const ARABIC_YEH_KAF_REGEX = /[\u064A\u0643]/;
const KV_PAIR_REGEX = /[A-Za-z_][A-Za-z0-9_.-]*=(?:"[^"]*"|'[^']*'|\S+)/g;

function detectConsistentColumnCount(lines: string[]): { delimiter: "," | "\t" | "|"; columns: number } | null {
  if (lines.length < 2) return null;
  const sample = lines.slice(0, 20);
  const delimiters: Array<"," | "\t" | "|"> = ["\t", "|", ","];
  for (const delim of delimiters) {
    if (!sample[0].includes(delim)) continue;
    const countFields = (line: string): number => {
      if (delim !== ",") return line.split(delim).length;
      let count = 1;
      let inQuotes = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            i += 1;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === "," && !inQuotes) {
          count += 1;
        }
      }
      return count;
    };
    const firstCount = countFields(sample[0]);
    if (firstCount < 2) continue;
    if (sample.every((line) => line.includes(delim) && countFields(line) === firstCount)) {
      return { delimiter: delim, columns: firstCount };
    }
  }
  return null;
}

function detectStructuredLogs(lines: string[]): boolean {
  if (lines.length < 2) return false;
  const sample = lines.slice(0, 10);
  let jsonlOk = true;
  let kvOk = true;
  for (const line of sample) {
    const trimmed = line.trim();
    if (jsonlOk) {
      if (!trimmed.startsWith("{")) {
        jsonlOk = false;
      } else {
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
            jsonlOk = false;
          }
        } catch {
          jsonlOk = false;
        }
      }
    }
    if (kvOk) {
      const pairs = trimmed.match(KV_PAIR_REGEX);
      if (!pairs || pairs.length < 2) {
        kvOk = false;
      }
    }
    if (!jsonlOk && !kvOk) return false;
  }
  return jsonlOk || kvOk;
}

function detectPersianText(text: string): boolean {
  if (PERSIAN_SPECIFIC_REGEX.test(text)) {
    return true;
  }
  return ARABIC_SCRIPT_REGEX.test(text) && ARABIC_YEH_KAF_REGEX.test(text);
}

// Recognition only inspects a bounded sample of the active input. Never run converters to rank them.
export function getInputSuggestionsWithReasons(
  input: string,
  pinned: ReadonlySet<string> = new Set(),
): ToolSuggestion[] {
  const sample = input.slice(0, 16384);
  const text = sample.trim();
  if (!text) return [];

  let candidates: Array<{ name: string; reason: string }>;
  const nonEmptyLines = sample.split(/\r\n|\r|\n/).filter((l) => l.trim().length > 0);
  const tableInfo = detectConsistentColumnCount(nonEmptyLines);

  if (/^[{[]/.test(text)) {
    if (input.length > 16384) return [];
    let isSingleJson = true;
    try {
      JSON.parse(text);
    } catch {
      isSingleJson = false;
    }
    if (isSingleJson) {
      candidates = [
        { name: "prettifyMinify", reason: "Valid JSON detected" },
        { name: "sortJsonKeys", reason: "Valid JSON detected" },
        { name: "jsonTransform", reason: "Valid JSON detected" },
      ];
    } else if (detectStructuredLogs(nonEmptyLines)) {
      candidates = [
        { name: "parseLogs", reason: "Structured logs detected" },
        { name: "filterLinesInclude", reason: "Structured logs detected" },
      ];
    } else {
      return [];
    }
  } else if (/^https?:\/\/[^\s]+$/i.test(text) && URL.canParse(text)) {
    candidates = [
      { name: "parseUrl", reason: "URL detected" },
      { name: "urlEncodeDecode", reason: "URL detected" },
    ];
  } else if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(text) || CSS_COLOR_FUNCTION_REGEX.test(text)) {
    candidates = [{ name: "convertColor", reason: "Color code detected" }];
  } else if (ISO_DATE_REGEX.test(text)) {
    candidates = [
      { name: "convertDateTime", reason: "ISO date detected" },
      { name: "relativeTime", reason: "ISO date detected" },
    ];
  } else if (/^\d{10}(?:\d{3})?$/.test(text)) {
    candidates = [
      { name: "convertDateTime", reason: "Unix timestamp detected" },
      { name: "relativeTime", reason: "Unix timestamp detected" },
    ];
  } else if (SUSPECT_INVISIBLE_REGEX.test(sample)) {
    candidates = [
      { name: "inspectText", reason: "Invisible characters detected" },
      { name: "sanitizeText", reason: "Invisible characters detected" },
    ];
  } else if (detectStructuredLogs(nonEmptyLines)) {
    candidates = [
      { name: "parseLogs", reason: "Structured logs detected" },
      { name: "filterLinesInclude", reason: "Structured logs detected" },
    ];
  } else if (tableInfo) {
    const reason = `${tableInfo.columns} columns detected`;
    candidates =
      tableInfo.delimiter === ","
        ? [
            { name: "formatContentAsTable", reason },
            { name: "csvColumns", reason },
            { name: "deduplicateLines", reason },
          ]
        : [
            { name: "formatContentAsTable", reason },
            { name: "alignToSeparator", reason },
            { name: "deduplicateLines", reason },
          ];
  } else if (detectPersianText(text)) {
    candidates = [
      { name: "unicodeNormalize", reason: "Persian text detected" },
      { name: "slugify", reason: "Persian text detected" },
      { name: "inspectText", reason: "Persian text detected" },
    ];
  } else if (/\S[^\r\n]*(?:\r\n|\r|\n)[^\r\n]*\S/.test(sample)) {
    candidates = [
      { name: "deduplicateLines", reason: "Multiline text detected" },
      { name: "sortLines", reason: "Multiline text detected" },
      { name: "joinLines", reason: "Multiline text detected" },
    ];
  } else {
    return [];
  }

  return candidates
    .map((c) => ({ commandId: "textPowerTools." + c.name, reason: c.reason }))
    .filter((s) => !pinned.has(s.commandId))
    .slice(0, 3);
}

export function suggestTools(input: string, pinned: ReadonlySet<string>): string[] {
  return getInputSuggestionsWithReasons(input, pinned).map((s) => s.commandId);
}
