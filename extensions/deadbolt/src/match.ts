import { DeadboltItem } from "./deadbolt";

/** How a query relates to one item: "visible" = matched the label, extra
 * field, or id (text already on screen); "details" = matched only inside
 * the hidden metadata text; null = no match. An empty query is "visible"
 * for every item. */
export type MatchSource = "visible" | "details" | null;

/** Every query word must appear in the item's label, extra field, id, or
 * metadata text, in any order, case-insensitive. */
export function matchSource(
  item: DeadboltItem,
  meta: string,
  query: string,
): MatchSource {
  if (!query.trim()) return "visible";
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const visible =
    ` ${item.label} ${item.extra ?? ""} deadbolt://${item.id} `.toLowerCase();
  const haystack = `${visible} ${meta}`.toLowerCase();
  if (!words.every((word) => haystack.includes(word))) return null;
  return words.every((word) => visible.includes(word)) ? "visible" : "details";
}
