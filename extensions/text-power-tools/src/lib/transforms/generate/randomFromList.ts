import { randomInt } from "node:crypto";
import { normalizeCount } from "../../params";
import { joinLines } from "../../types";

export type ListDelimiter = "comma" | "line";
export type ListUniqueMode = "none" | "uniqueRow" | "uniqueValue";

function pickRandom<T>(arr: readonly T[]): T {
  return arr[randomInt(0, arr.length)];
}

function sampleWithoutReplacement<T>(pool: readonly T[], count: number): T[] {
  const copy = [...pool];
  for (let i = 0; i < count; i++) {
    const j = randomInt(i, copy.length);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.slice(0, count);
}

export function generateRandomFromList(
  rawList: string,
  count: number,
  delimiter: ListDelimiter = "comma",
  uniqueMode: ListUniqueMode = "none",
): string {
  const items = (delimiter === "line" ? rawList.split(/\r?\n/) : rawList.split(","))
    .map((x) => x.trim())
    .filter((x) => x !== "");
  if (items.length === 0) {
    throw new Error(
      delimiter === "line"
        ? "Please enter at least one non-empty line."
        : "Please enter at least one comma-separated item.",
    );
  }
  const n = normalizeCount(count);
  if (uniqueMode === "uniqueRow") {
    if (n > items.length) {
      throw new Error(`Cannot pick ${n} unique rows — only ${items.length} available.`);
    }
    return joinLines(sampleWithoutReplacement(items, n));
  }
  if (uniqueMode === "uniqueValue") {
    const uniqueItems = Array.from(new Set(items));
    if (n > uniqueItems.length) {
      throw new Error(
        `Cannot pick ${n} unique values — only ${uniqueItems.length} distinct value${uniqueItems.length === 1 ? "" : "s"} available.`,
      );
    }
    return joinLines(sampleWithoutReplacement(uniqueItems, n));
  }
  return joinLines(Array.from({ length: n }, () => pickRandom(items)));
}
