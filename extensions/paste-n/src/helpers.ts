import {
  ITEM_SEPARATOR,
  MAX_HISTORY_ITEMS,
  MIN_PASTE_COUNT,
  ORDER_TITLES,
  PASTE_ORDER,
  type PasteOrder,
} from "./constants.ts";
import type { PasteFailureReason, PasteFormat, PreparedPaste, TextRead } from "./types.ts";

function isValidCount(count: number): boolean {
  return Number.isSafeInteger(count) && count >= MIN_PASTE_COUNT && count <= MAX_HISTORY_ITEMS;
}

export function countsFor(max: number): number[] {
  return isValidCount(max)
    ? Array.from({ length: max - MIN_PASTE_COUNT + 1 }, (_, index) => index + MIN_PASTE_COUNT)
    : [];
}

export function getOrders(): readonly PasteOrder[] {
  return Object.values(PASTE_ORDER);
}

export function parsePasteOrder(value: unknown): PasteOrder | undefined {
  return getOrders().find((order) => order === value);
}

export function pasteOrderOptions(defaultOrder: PasteOrder): {
  value: PasteOrder;
  title: string;
}[] {
  const otherOrders = getOrders().filter((order) => order !== defaultOrder);

  return [defaultOrder].concat(otherOrders).map((value) => ({
    value,
    title: value === defaultOrder ? `${ORDER_TITLES[value]} (Default)` : ORDER_TITLES[value],
  }));
}

export function decodeSeparator(value: unknown): string {
  if (typeof value !== "string") return ITEM_SEPARATOR;
  return value.replace(/\\[\\n]/g, (escape) => (escape === "\\n" ? "\n" : "\\"));
}

export function composeText(
  items: readonly string[],
  { order, separator = ITEM_SEPARATOR }: PasteFormat,
): string {
  switch (order) {
    case PASTE_ORDER.NEWEST_FIRST:
      return items.join(separator);
    case PASTE_ORDER.OLDEST_FIRST:
      return [...items].reverse().join(separator);
  }
}

export function failure<R extends PasteFailureReason>(reason: R) {
  return { ok: false, reason } as const;
}

function isFulfilledRead(read: TextRead): read is PromiseFulfilledResult<string | undefined> {
  return read.status === "fulfilled";
}

function isText(item: unknown): item is string {
  return typeof item === "string";
}

export function preparePaste(reads: readonly TextRead[], format: PasteFormat): PreparedPaste {
  if (!reads.every(isFulfilledRead)) {
    return failure("read-failed");
  }

  const items = reads.map((read) => read.value);
  if (!items.every(isText)) {
    return failure("unavailable");
  }

  return { ok: true, text: composeText(items, format) };
}
