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
  const normalized = ` ${rawWords.join(" ").toLowerCase()} `;
  const hasExplicitState =
    rawWords.some((word) => {
      const code = word.toLowerCase();
      return code !== "in" && states.has(code);
    }) || [...stateNames].some((name) => normalized.includes(` ${name} `));

  const tokens = rawWords.map((raw, index) => {
    const lower = raw.toLowerCase();
    const prev = rawWords[index - 1] ?? "";
    const followsDimension = /^\d{1,3}(?:\.\d+)?$/.test(prev);
    // Keep the dimension in "6 in" but skip the preposition in "pipe in Texas".
    const isPreposition =
      lower === "in" && raw !== "IN" && !followsDimension && hasExplicitState;
    const isStateCode =
      states.has(lower) && !(lower === "in" && followsDimension);
    const unit = raw.toUpperCase();
    const isNumber = /^\d+$/.test(lower);
    const isYear = /^(19|20)\d{2}$/.test(lower);
    return {
      lower,
      isPreposition,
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
