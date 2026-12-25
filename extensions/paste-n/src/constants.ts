import type { PasteFailureReason } from "./types.ts";

export const MIN_PASTE_COUNT = 2;
// The Raycast Clipboard API supports offsets 0–5.
export const MAX_HISTORY_ITEMS = 6;
export const ITEM_SEPARATOR = "";

export const PASTE_ORDER = Object.freeze({
  NEWEST_FIRST: "newest-first",
  OLDEST_FIRST: "oldest-first",
} as const);

export type PasteOrder = (typeof PASTE_ORDER)[keyof typeof PASTE_ORDER];

export const ORDER_TITLES: Readonly<Record<PasteOrder, string>> = Object.freeze({
  [PASTE_ORDER.NEWEST_FIRST]: "Newest First",
  [PASTE_ORDER.OLDEST_FIRST]: "Oldest First",
});

export const FAILURE_MESSAGES = Object.freeze({
  "invalid-count": "Select a supported number of items.",
  unavailable: "Not enough text items. Check Clipboard History or select fewer items.",
  "read-failed": "Check that Clipboard History is enabled, then try again.",
  "paste-failed": "Check the active application's paste permissions, then try again.",
} as const satisfies Readonly<Record<PasteFailureReason, string>>);
