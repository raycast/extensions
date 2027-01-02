import { parseCsvRows, columnValues } from "../csv";
import { joinLines, splitLinesPreserveEmpty } from "../../types";

export function keepRandomLines(
  input: string,
  amount: number,
  unit: "integer" | "percentage",
  header = false,
  groupColumn?: number,
): string {
  if (!Number.isFinite(amount)) {
    throw new Error("Line count must be a valid number.");
  }
  if (unit === "percentage" && (amount < 1 || amount > 99)) {
    throw new Error("Percentage must be between 1 and 99.");
  }
  if (unit === "integer" && amount < 1) {
    throw new Error("Line count must be a positive number.");
  }

  const rows =
    groupColumn !== undefined
      ? parseCsvRows(input)
      : splitLinesPreserveEmpty(input).map((raw) => ({ raw, fields: [raw] }));
  const keys = groupColumn !== undefined ? columnValues(rows, groupColumn) : undefined;
  const groups = new Map<string, number[]>();
  for (let i = header ? 1 : 0; i < rows.length; i++) {
    const key = keys?.[i] ?? "";
    const indices = groups.get(key) ?? [];
    indices.push(i);
    groups.set(key, indices);
  }
  const chosen = new Set<number>();
  if (header) chosen.add(0);
  for (const indices of groups.values()) {
    const n = indices.length;
    const count = Math.min(n, Math.floor(unit === "percentage" ? n * (amount / 100) : amount));
    for (let j = n - count; j < n; j++) {
      const t = indices[Math.floor(Math.random() * (j + 1))];
      chosen.add(chosen.has(t) ? indices[j] : t);
    }
  }
  return joinLines(rows.filter((_, i) => chosen.has(i)).map((row) => row.raw));
}
