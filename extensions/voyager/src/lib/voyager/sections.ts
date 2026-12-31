import type { CatalogItem } from "./protocol.ts";

export const UNGROUPED_SECTION_TITLE = "Pinned Tabs";

export type Section<T> = { key: string; title: string; items: T[] };

/**
 * Splits pinned tabs into group sections in app order. Section order follows where each group first appears.
 * Tabs without a group or with an empty group name land in the "Pinned Tabs" section.
 */
export function groupCatalog(items: readonly CatalogItem[]): Section<CatalogItem>[] {
  const sections: Section<CatalogItem>[] = [];
  const byKey = new Map<string, Section<CatalogItem>>();
  for (const item of items) {
    const title = item.group?.title.trim() ?? "";
    const named = item.group !== undefined && title !== "";
    const key = named ? `group:${item.group?.id}` : "ungrouped";
    let section = byKey.get(key);
    if (!section) {
      section = { key, title: named ? title : UNGROUPED_SECTION_TITLE, items: [] };
      byKey.set(key, section);
      sections.push(section);
    }
    section.items.push(item);
  }
  return sections;
}

/** Narrows case-insensitively by title and pinned folder name. A blank query returns everything. */
export function filterCatalog(items: readonly CatalogItem[], query: string): CatalogItem[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [...items];
  return items.filter(
    (item) => item.title.toLowerCase().includes(needle) || (item.locationName ?? "").toLowerCase().includes(needle),
  );
}

/**
 * Pinned tabs shown in the Browse start list: folders and collections. Home lives in Locations and chat pinned tabs belong to Search Pinned Tabs.
 * Folders and collections push in with ⏎. Collections are addressed by their catalog token.
 */
export function browsablePinned(items: readonly CatalogItem[]): CatalogItem[] {
  return items.filter((item) => item.kind === "folder" || item.kind === "collection");
}
