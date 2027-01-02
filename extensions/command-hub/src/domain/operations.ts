import { newId } from "./ids";
import { nextItemOrder, nextSectionOrder, normalizeOrder, sectionItems, sortSections, sortItems } from "./order";
import { toggleFavoriteRef } from "./favorites";
import {
  addCatalogEntryToSection,
  referencedTargetKeys,
  uncategorizedCatalogKeys as computeUncategorizedCatalogKeys,
} from "./favorites";
import type { Catalog } from "./catalog";
import type { HubConfig, HubItem, HubSection, ItemDraft, ItemType } from "./types";
import { MAX_TITLE_LENGTH } from "./types";
import { collapseWhitespace, splitList, uniqueCaseInsensitive } from "../utils/strings";

export class DomainError extends Error {
  override name = "DomainError";
}

export interface MutationContext {
  now?: Date;
  id?: string;
}

interface SectionInput {
  title: string;
  icon: string;
  aliases?: string[];
}

export type SectionDeleteMode = { mode: "delete-items" } | { mode: "move-items"; targetSectionId: string };

export type Direction = "up" | "down";

function contextNow(context: MutationContext): string {
  return (context.now ?? new Date()).toISOString();
}

function contextId(context: MutationContext, prefix: "section" | "item"): string {
  return context.id ?? newId(prefix);
}

function normalizedTitle(value: string): string {
  const title = collapseWhitespace(value);
  if (!title) throw new DomainError("Title cannot be empty.");
  if (title.length > MAX_TITLE_LENGTH) {
    throw new DomainError(`Title must be at most ${MAX_TITLE_LENGTH} characters.`);
  }
  return title;
}

function normalizeAliases(value: readonly string[] | undefined): string[] {
  return uniqueCaseInsensitive(splitList((value ?? []).join("\n")));
}

function assertUniqueSectionTitle(sections: readonly HubSection[], title: string, exceptSectionId?: string): void {
  const target = title.toLocaleLowerCase();
  const duplicate = sections.some(
    (section) => section.id !== exceptSectionId && section.title.toLocaleLowerCase() === target,
  );
  if (duplicate) throw new DomainError(`A section named "${title}" already exists.`);
}

function sectionById(config: HubConfig, sectionId: string): HubSection {
  const section = config.sections.find((candidate) => candidate.id === sectionId);
  if (!section) throw new DomainError("Section not found.");
  return section;
}

function itemById(config: HubConfig, itemId: string): HubItem {
  const item = config.items.find((candidate) => candidate.id === itemId);
  if (!item) throw new DomainError("Item not found.");
  return item;
}

function finishWith(config: HubConfig, sections: HubSection[], items: HubItem[], now: string): HubConfig {
  const normalized = normalizeOrder(sections, items);
  return {
    ...config,
    sections: normalized.sections,
    items: normalized.items,
    updatedAt: now,
  };
}

export function createSection(config: HubConfig, input: SectionInput, context: MutationContext = {}): HubConfig {
  if (config.sections.length >= 100) throw new DomainError("Command Hub supports at most 100 sections.");
  const title = normalizedTitle(input.title);
  assertUniqueSectionTitle(config.sections, title);
  const now = contextNow(context);
  const section: HubSection = {
    id: contextId(context, "section"),
    title,
    icon: collapseWhitespace(input.icon) || "folder",
    aliases: normalizeAliases(input.aliases),
    order: nextSectionOrder(config.sections),
  };
  return finishWith(config, [...config.sections, section], config.items, now);
}

export function updateSection(
  config: HubConfig,
  sectionId: string,
  patch: Partial<SectionInput>,
  context: MutationContext = {},
): HubConfig {
  const current = sectionById(config, sectionId);
  const title = patch.title === undefined ? current.title : normalizedTitle(patch.title);
  assertUniqueSectionTitle(config.sections, title, sectionId);
  const sections = config.sections.map((section) =>
    section.id === sectionId
      ? {
          ...section,
          title,
          icon: patch.icon === undefined ? section.icon : collapseWhitespace(patch.icon) || "folder",
          aliases: patch.aliases === undefined ? section.aliases : normalizeAliases(patch.aliases),
        }
      : section,
  );
  return finishWith(config, sections, config.items, contextNow(context));
}

export function moveSection(
  config: HubConfig,
  sectionId: string,
  direction: Direction,
  context: MutationContext = {},
): HubConfig {
  const ordered = sortSections(config.sections);
  const index = ordered.findIndex((section) => section.id === sectionId);
  if (index === -1) throw new DomainError("Section not found.");
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= ordered.length) return config;
  const current = ordered[index]!;
  const other = ordered[swapWith]!;
  const sections = config.sections.map((section) => {
    if (section.id === current.id) return { ...section, order: other.order };
    if (section.id === other.id) return { ...section, order: current.order };
    return section;
  });
  return finishWith(config, sections, config.items, contextNow(context));
}

export function deleteSection(
  config: HubConfig,
  sectionId: string,
  options: SectionDeleteMode,
  context: MutationContext = {},
): HubConfig {
  const section = sectionById(config, sectionId);
  const containedItems = sortItems(config.items.filter((item) => item.sectionId === sectionId));
  let items = config.items;

  if (containedItems.length > 0) {
    if (options.mode === "move-items") {
      if (options.targetSectionId === sectionId) {
        throw new DomainError("Choose a different section to move the items to.");
      }
      sectionById(config, options.targetSectionId);
      let targetOrder = nextItemOrder(config.items, options.targetSectionId);
      const moved = containedItems.map((item) => ({
        ...item,
        sectionId: options.targetSectionId,
        order: targetOrder++,
      }));
      const movedById = new Map(moved.map((item) => [item.id, item]));
      items = config.items.map((item) => movedById.get(item.id) ?? item);
    } else {
      items = config.items.filter((item) => item.sectionId !== sectionId);
    }
  }

  const sections = config.sections.filter((candidate) => candidate.id !== section.id);
  return finishWith(config, sections, items, contextNow(context));
}

export function createItem(config: HubConfig, draft: ItemDraft, context: MutationContext = {}): HubConfig {
  if (config.items.length >= 5_000) throw new DomainError("Command Hub supports at most 5000 items.");
  sectionById(config, draft.sectionId);
  const title = normalizedTitle(draft.title);
  const now = contextNow(context);
  const item = {
    ...draft,
    title,
    aliases: normalizeAliases(draft.aliases),
    keywords: normalizeAliases(draft.keywords),
    id: contextId(context, "item"),
    order: nextItemOrder(config.items, draft.sectionId),
    createdAt: now,
    updatedAt: now,
  } as HubItem;
  return finishWith(config, config.sections, [...config.items, item], now);
}

export function updateItem(
  config: HubConfig,
  itemId: string,
  draft: ItemDraft,
  context: MutationContext = {},
): HubConfig {
  const current = itemById(config, itemId);
  sectionById(config, draft.sectionId);
  const title = normalizedTitle(draft.title);
  const now = contextNow(context);
  const sectionChanged = current.sectionId !== draft.sectionId;
  const order = sectionChanged ? nextItemOrder(config.items, draft.sectionId) : current.order;
  const item = {
    ...draft,
    title,
    aliases: normalizeAliases(draft.aliases),
    keywords: normalizeAliases(draft.keywords),
    id: current.id,
    order,
    createdAt: current.createdAt,
    updatedAt: now,
  } as HubItem;
  const items = config.items.map((candidate) => (candidate.id === itemId ? item : candidate));
  return finishWith(config, config.sections, items, now);
}

export function deleteItem(config: HubConfig, itemId: string, context: MutationContext = {}): HubConfig {
  itemById(config, itemId);
  return finishWith(
    config,
    config.sections,
    config.items.filter((item) => item.id !== itemId),
    contextNow(context),
  );
}

export function moveItemToSection(
  config: HubConfig,
  itemId: string,
  sectionId: string,
  context: MutationContext = {},
): HubConfig {
  const item = itemById(config, itemId);
  sectionById(config, sectionId);
  if (item.sectionId === sectionId) return config;
  const now = contextNow(context);
  const moved: HubItem = {
    ...item,
    sectionId,
    order: nextItemOrder(config.items, sectionId),
    updatedAt: now,
  } as HubItem;
  return finishWith(
    config,
    config.sections,
    config.items.map((candidate) => (candidate.id === itemId ? moved : candidate)),
    now,
  );
}

export function moveItem(
  config: HubConfig,
  itemId: string,
  direction: Direction,
  context: MutationContext = {},
): HubConfig {
  const item = itemById(config, itemId);
  const siblings = sectionItems(config.items, item.sectionId);
  const index = siblings.findIndex((candidate) => candidate.id === itemId);
  if (index === -1) throw new DomainError("Item not found.");
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= siblings.length) return config;
  const other = siblings[swapWith]!;
  const now = contextNow(context);
  const items = config.items.map((candidate) => {
    if (candidate.id === item.id) return { ...candidate, order: other.order, updatedAt: now };
    if (candidate.id === other.id) return { ...candidate, order: item.order, updatedAt: now };
    return candidate;
  });
  return finishWith(config, config.sections, items as HubItem[], now);
}

export function moveAllItems(
  config: HubConfig,
  fromSectionId: string,
  toSectionId: string,
  context: MutationContext = {},
): HubConfig {
  sectionById(config, fromSectionId);
  sectionById(config, toSectionId);
  if (fromSectionId === toSectionId) return config;
  const itemsToMove = sectionItems(config.items, fromSectionId);
  if (itemsToMove.length === 0) return config;
  const now = contextNow(context);
  let order = nextItemOrder(config.items, toSectionId);
  const movedById = new Map(
    itemsToMove.map((item) => [
      item.id,
      { ...item, sectionId: toSectionId, order: order++, updatedAt: now } as HubItem,
    ]),
  );
  return finishWith(
    config,
    config.sections,
    config.items.map((item) => movedById.get(item.id) ?? item),
    now,
  );
}

export function sectionItemCounts(config: HubConfig): Map<string, number> {
  const counts = new Map<string, number>();
  for (const section of config.sections) counts.set(section.id, 0);
  for (const item of config.items) {
    counts.set(item.sectionId, (counts.get(item.sectionId) ?? 0) + 1);
  }
  return counts;
}

export function toggleItemFavorite(config: HubConfig, kind: ItemType, key: string): HubConfig {
  return toggleFavoriteRef(config, kind, key);
}

export function favoriteCatalogEntry(config: HubConfig, kind: ItemType, key: string): HubConfig {
  return toggleFavoriteRef(config, kind, key);
}

export function addCatalogItemToSection(
  config: HubConfig,
  catalog: Catalog,
  kind: ItemType,
  key: string,
  sectionId: string,
): HubConfig {
  return addCatalogEntryToSection(config, catalog, kind, key, sectionId);
}

export function referencedCatalogKeys(config: HubConfig): Set<string> {
  return referencedTargetKeys(config);
}

export function uncategorizedCatalogKeys(catalog: Catalog, config: HubConfig): Set<string> {
  return computeUncategorizedCatalogKeys(catalog, config);
}
