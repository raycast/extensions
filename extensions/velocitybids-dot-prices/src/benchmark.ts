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

export function filterRows(rows: Benchmark[], kind: string, query: string) {
  const words = query.toLowerCase().trim().split(/\s+/);
  const states = new Set(rows.map((row) => row.code.toLowerCase()));
  return rows.filter((row) => {
    if (kind && row.kind !== kind) return false;
    const fields = [
      row.code,
      row.state,
      row.item,
      row.kind,
      row.unit,
      units[row.unit],
      row.period,
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) =>
      word.length === 2 && states.has(word)
        ? row.code.toLowerCase() === word
        : fields.includes(word),
    );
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
