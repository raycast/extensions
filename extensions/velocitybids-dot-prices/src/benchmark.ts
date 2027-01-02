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

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function filterRows(rows: Benchmark[], kind: string, query: string) {
  const rawWords = query.trim().split(/\s+/).filter(Boolean);
  const states = new Set(rows.map((row) => row.code.toLowerCase()));
  const stateNames = new Set(rows.map((row) => row.state.toLowerCase()));
  const words = rawWords.map((word) => word.toLowerCase());
  const startsState = (i: number) =>
    states.has(words[i]) ||
    stateNames.has(words[i]) ||
    stateNames.has(`${words[i]} ${words[i + 1]}`);

  const hasOtherState = words.some(
    (word, i) => word !== "in" && startsState(i),
  );

  const tokens = rawWords.map((raw, index) => {
    const lower = raw.toLowerCase();
    const prev = rawWords[index - 1] ?? "";
    const followsDimension = /^\d{1,3}(?:\.\d+)?$/.test(prev);
    const next = words[index + 1] ?? "";
    // Distinguish "pipe in Texas", "TX asphalt in 2026", "in 2026 milling", "6 in" and "IN pipe".
    const isPreposition =
      lower === "in" &&
      raw !== "IN" &&
      !followsDimension &&
      (startsState(index + 1) || (index > 0 && /^(19|20)\d{2}$/.test(next)));
    const isInch =
      lower === "in" && !isPreposition && (followsDimension || hasOtherState);
    const isStateCode = states.has(lower) && !isPreposition && !isInch;
    const unit = raw.toUpperCase();
    const isNumber = /^\d+$/.test(lower);
    const isYear = /^(19|20)\d{2}$/.test(lower);
    return {
      lower,
      isPreposition,
      isInch,
      isStateCode,
      unit: Object.hasOwn(units, unit) ? unit : null,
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
      if (token.isPreposition) return true;
      if (token.isInch) return /\bin\b/i.test(row.item);
      if (token.unit) return row.unit === token.unit;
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
