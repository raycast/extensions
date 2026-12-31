export interface Benchmark {
  state: string;
  code: string;
  item: string;
  unit: string;
  median: string;
  band: string;
  sample: string;
  period: string;
  kind: string;
  url: string;
}
const units: Record<string, string> = {
  SY: "square yard",
  LF: "linear foot",
  CY: "cubic yard",
  SF: "square foot",
  TON: "ton",
  ACRE: "acre",
  EA: "each",
  GAL: "gallon",
  LB: "pound",
};

const AMBIGUOUS_STATE_CODES = new Set([
  "al",
  "de",
  "hi",
  "id",
  "in",
  "la",
  "ma",
  "me",
  "oh",
  "ok",
  "or",
  "pa",
]);

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function filterRows(rows: Benchmark[], kind: string, query: string) {
  const rawWords = query.trim().split(/\s+/).filter(Boolean);
  const states = new Set(rows.map((row) => row.code.toLowerCase()));
  const hasUnambiguousState = rawWords.some((raw) => {
    const lower = raw.toLowerCase();
    return (
      lower.length === 2 &&
      states.has(lower) &&
      !AMBIGUOUS_STATE_CODES.has(lower)
    );
  });

  const tokens = rawWords.map((raw, index) => {
    const lower = raw.toLowerCase();
    const prev = rawWords[index - 1] ?? "";
    const followsNumber = /^\d+(?:\.\d+)?$/.test(prev);
    const isAmbiguous = AMBIGUOUS_STATE_CODES.has(lower);
    const isStateCode =
      lower.length === 2 &&
      states.has(lower) &&
      !followsNumber &&
      (!isAmbiguous ||
        raw === raw.toUpperCase() ||
        (index === 0 && !hasUnambiguousState));
    const isNumber = /^\d+$/.test(lower);
    const isYear = /^(19|20)\d{2}$/.test(lower);
    return {
      lower,
      isStateCode,
      isYear,
      wordRegex: isNumber
        ? new RegExp(`(?:^|[^0-9a-z])${escapeRegExp(lower)}(?:$|[^0-9a-z])`)
        : null,
    };
  });

  return rows.filter((row) => {
    if (kind && row.kind !== kind) return false;
    if (tokens.length === 0) return true;
    const primaryFields = [
      row.code,
      row.state,
      row.item,
      row.kind,
      row.unit,
      units[row.unit],
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    const allFields = `${primaryFields} ${row.period.toLowerCase()}`;

    return tokens.every((token) => {
      if (token.isStateCode) {
        return row.code.toLowerCase() === token.lower;
      }
      if (token.wordRegex) {
        return token.wordRegex.test(token.isYear ? allFields : primaryFields);
      }
      return allFields.includes(token.lower);
    });
  });
}

export function citation(row: Benchmark) {
  const metric = row.unit
    ? "winning unit price per " + units[row.unit]
    : row.kind.toLowerCase();
  return [
    row.state + " (" + row.code + "), " + row.item + ", " + row.period,
    "Median " + metric + ": " + row.median + " (P25 to P75: " + row.band + ")",
    row.sample,
    "Source: VelocityBids, " +
      (row.unit ? "2026-12-21-r2" : "2027 index") +
      " " +
      row.url,
  ].join("\n");
}
