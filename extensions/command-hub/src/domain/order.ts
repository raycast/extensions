import type { HubSection, HubItem } from "./types";

export function sortSections(sections: readonly HubSection[]): HubSection[] {
  return [...sections].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
}

export function sortItems(items: readonly HubItem[]): HubItem[] {
  return [...items].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
}

export function sectionItems(items: readonly HubItem[], sectionId: string): HubItem[] {
  return sortItems(items.filter((item) => item.sectionId === sectionId));
}

export function getAllSectionItems(items: readonly HubItem[], sectionId: string): HubItem[] {
  return items.filter((item) => item.sectionId === sectionId);
}

/**
 * Normalizes order values. Sections are ordered globally, items are ordered
 * inside their section. The returned arrays are new stable copies.
 */
export function normalizeOrder(
  sections: readonly HubSection[],
  items: readonly HubItem[],
): {
  sections: HubSection[];
  items: HubItem[];
} {
  const orderedSections = sortSections(sections).map((section, index) => ({ ...section, order: index }));
  const orderedItems: HubItem[] = [];

  for (const section of orderedSections) {
    const itemsInSection = sectionItems(items, section.id);
    itemsInSection.forEach((item, index) => {
      orderedItems.push({ ...item, order: index } as HubItem);
    });
  }

  // Keep orphaned items (e.g. while editing) at the end so they are not lost.
  const knownIds = new Set(orderedSections.map((section) => section.id));
  const orphans = sortItems(items.filter((item) => !knownIds.has(item.sectionId))).map((item, index) => ({
    ...item,
    order: index,
  })) as HubItem[];

  return { sections: orderedSections, items: [...orderedItems, ...orphans] };
}

export function nextSectionOrder(sections: readonly HubSection[]): number {
  return sections.reduce((max, section) => Math.max(max, section.order), -1) + 1;
}

export function nextItemOrder(items: readonly HubItem[], sectionId: string): number {
  return sectionItems(items, sectionId).reduce((max, item) => Math.max(max, item.order), -1) + 1;
}

/** Sections that contain at least one item. Used to hide empty sections from views while keeping them in the config. */
export function nonEmptySections(sections: readonly HubSection[], items: readonly HubItem[]): HubSection[] {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.sectionId, (counts.get(item.sectionId) ?? 0) + 1);
  return sections.filter((section) => (counts.get(section.id) ?? 0) > 0);
}

/**
 * Section entries for the Open Command Hub filter dropdown.
 *
 * Empty sections are hidden from the dropdown (they stay in the configuration and in
 * the Manage view). "All Sections" and "Favorites" chips are rendered separately and
 * are not part of this list.
 */
export function dropdownSections(sections: readonly HubSection[], items: readonly HubItem[]): HubSection[] {
  return nonEmptySections(sections, items);
}
