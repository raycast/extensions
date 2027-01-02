import type { Catalog, DiscoveredApplication, DiscoveredRaycastCommand, DiscoveredScriptCommand } from "./catalog";
import {
  applicationDraft,
  applicationTargetKey,
  catalogEntriesForKind,
  catalogEntryTargetKey,
  commandDraft,
  commandTargetKey,
  itemTargetKey,
  scriptDraft,
  scriptTargetKey,
} from "./catalog";
import type { FavoriteRef, HubConfig, HubItem, ItemType } from "./types";
import { ITEM_TYPES } from "./types";
import { sectionItems } from "./order";

export function isFavoriteRef(value: unknown): value is FavoriteRef {
  return (
    isRecord(value) &&
    typeof value["kind"] === "string" &&
    (ITEM_TYPES as readonly string[]).includes(value["kind"]) &&
    typeof value["key"] === "string" &&
    value["key"].trim().length > 0 &&
    value["key"].length <= 512
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeKind(kind: string): ItemType {
  return (ITEM_TYPES as readonly string[]).includes(kind) ? (kind as ItemType) : "url";
}

export function normalizeFavoriteRefs(value: unknown): FavoriteRef[] {
  if (!Array.isArray(value)) return [];
  const refs: FavoriteRef[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!isFavoriteRef(entry)) continue;
    const kind = normalizeKind(entry.kind);
    const key = entry.key.trim();
    if (!key) continue;
    const refKey = favoriteRefKey({ kind, key });
    if (seen.has(refKey)) continue;
    seen.add(refKey);
    refs.push({ kind, key });
  }
  return refs.slice(0, 1000);
}

export function favoriteRefKey(ref: FavoriteRef): string {
  return `${ref.kind}|${ref.key}`;
}

export function itemIsFavorite(config: HubConfig, item: HubItem): boolean {
  return config.favorites.some((ref) => ref.kind === item.type && ref.key === itemTargetKey(item));
}

export function catalogEntryIsFavorite(config: HubConfig, kind: ItemType, key: string): boolean {
  return config.favorites.some((ref) => ref.kind === kind && ref.key === key);
}

export function toggleFavoriteRef(config: HubConfig, kind: ItemType, key: string): HubConfig {
  const trimmed = key.trim();
  if (!trimmed) return config;
  const existing = config.favorites.some((ref) => ref.kind === kind && ref.key === trimmed);
  const refs = config.favorites.filter((ref) => !(ref.kind === kind && ref.key === trimmed));
  return {
    ...config,
    favorites: existing ? refs : [...refs, { kind, key: trimmed }],
    updatedAt: new Date().toISOString(),
  };
}

export function favoritesOverview(config: HubConfig): string {
  const count = config.favorites.length;
  if (count === 0) return "No favorites yet. Add items from your sections or the catalog.";
  return `${count} favorite${count === 1 ? "" : "s"} across all sections.`;
}

export interface ResolvedFavorite {
  kind: ItemType;
  key: string;
  item?: HubItem;
  application?: DiscoveredApplication;
  command?: DiscoveredRaycastCommand;
  script?: DiscoveredScriptCommand;
}

export function resolveFavorites(config: HubConfig, catalog: Catalog): ResolvedFavorite[] {
  const resolved: ResolvedFavorite[] = [];
  const seen = new Set<string>();
  for (const ref of config.favorites) {
    const refKey = favoriteRefKey(ref);
    if (seen.has(refKey)) continue;
    seen.add(refKey);
    const item = config.items.find(
      (candidate: HubItem) => candidate.type === ref.kind && itemTargetKey(candidate) === ref.key,
    );
    if (item) {
      resolved.push({ kind: ref.kind, key: ref.key, item });
      continue;
    }
    if (ref.kind === "application") {
      const app = catalog.applications.find(
        (candidate: DiscoveredApplication) => applicationTargetKey(candidate) === ref.key,
      );
      if (app) {
        resolved.push({ kind: ref.kind, key: ref.key, application: app });
        continue;
      }
    } else if (ref.kind === "raycast-command") {
      const command = catalog.commands.find(
        (candidate: DiscoveredRaycastCommand) => commandTargetKey(candidate) === ref.key,
      );
      if (command) {
        resolved.push({ kind: ref.kind, key: ref.key, command });
        continue;
      }
    } else if (ref.kind === "script-command") {
      const script = catalog.scripts.find(
        (candidate: DiscoveredScriptCommand) => scriptTargetKey(candidate) === ref.key,
      );
      if (script) {
        resolved.push({ kind: ref.kind, key: ref.key, script });
        continue;
      }
    }
    resolved.push({ kind: ref.kind, key: ref.key });
  }
  return resolved;
}

export function referencedTargetKeys(config: HubConfig): Set<string> {
  const keys = new Set<string>();
  for (const item of config.items) keys.add(`${item.type}|${itemTargetKey(item)}`);
  for (const favorite of config.favorites) keys.add(`${favorite.kind}|${favorite.key}`);
  return keys;
}

export function uncategorizedCatalogKeys(catalog: Catalog, config: HubConfig): Set<string> {
  const referenced = referencedTargetKeys(config);
  const missing = new Set<string>();
  for (const app of catalog.applications) missing.add(`application|${applicationTargetKey(app)}`);
  for (const command of catalog.commands) missing.add(`raycast-command|${commandTargetKey(command)}`);
  for (const script of catalog.scripts) missing.add(`script-command|${scriptTargetKey(script)}`);
  const result = new Set<string>();
  for (const key of missing) if (!referenced.has(key)) result.add(key);
  return result;
}

export function addCatalogEntryToSection(
  config: HubConfig,
  catalog: Catalog,
  kind: ItemType,
  key: string,
  sectionId: string,
): HubConfig {
  const entries = catalogEntriesForKind(catalog, kind);
  const entry = entries.find((candidate) => catalogEntryTargetKey(kind, candidate) === key);
  if (!entry) return config;
  const alreadyInSection = config.items.some(
    (item) => item.type === kind && item.sectionId === sectionId && itemTargetKey(item) === key,
  );
  if (alreadyInSection) return config;
  const draft =
    kind === "application"
      ? applicationDraft(entry as DiscoveredApplication, sectionId)
      : kind === "raycast-command"
        ? commandDraft(entry as DiscoveredRaycastCommand, sectionId)
        : scriptDraft(entry as DiscoveredScriptCommand, sectionId);
  const created = {
    ...draft,
    id: `item-${config.items.length + 1}-${Date.now()}`,
    order: sectionItems(config.items, sectionId).length,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as HubItem;
  return { ...config, items: [...config.items, created], updatedAt: new Date().toISOString() };
}

/**
 * Migrates version 1 configurations that stored favorites as a dedicated
 * "Favorites" section containing duplicate item entries. Duplicates are
 * replaced with stable favorite references and items are re-homed into a
 * regular section. Items whose target already exists elsewhere are dropped.
 */
export function migrateFavoritesSection(config: HubConfig): HubConfig {
  const favoritesSection = config.sections.find((section) => section.title.toLocaleLowerCase() === "favorites");
  if (!favoritesSection) return { ...config, favorites: normalizeFavoriteRefs(config.favorites) };

  const refs: FavoriteRef[] = [];
  const seen = new Set<string>();
  const kept: HubItem[] = [];
  const existingTargetSection =
    config.sections.find(
      (section) => section.id !== favoritesSection.id && section.title.toLocaleLowerCase() === "applications",
    ) ?? config.sections.find((section) => section.id !== favoritesSection.id);
  const createdTargetSection = existingTargetSection === undefined;
  const usedIds = new Set([
    ...config.sections.filter((section) => section.id !== favoritesSection.id).map((section) => section.id),
    ...config.items.map((item) => item.id),
  ]);
  let generatedSectionId = "migrated-items";
  let generatedSuffix = 2;
  while (usedIds.has(generatedSectionId)) {
    generatedSectionId = `migrated-items-${generatedSuffix}`;
    generatedSuffix += 1;
  }
  const targetSection = existingTargetSection ?? {
    id: generatedSectionId,
    title: "Imported Items",
    icon: "folder",
    aliases: [],
    order: 0,
  };

  for (const item of config.items) {
    if (item.sectionId !== favoritesSection.id) {
      kept.push(item);
      continue;
    }
    const key = itemTargetKey(item);
    const refKey = `${item.type}|${key}`;
    if (!seen.has(refKey)) {
      seen.add(refKey);
      refs.push({ kind: item.type, key });
    }
    const duplicateElsewhere = config.items.some(
      (candidate) =>
        candidate.id !== item.id &&
        candidate.sectionId !== favoritesSection.id &&
        candidate.type === item.type &&
        itemTargetKey(candidate) === key,
    );
    if (!duplicateElsewhere && targetSection.id !== favoritesSection.id) {
      kept.push({ ...item, sectionId: targetSection.id });
    }
  }

  return {
    ...config,
    version: 2,
    sections: [
      ...config.sections.filter((section) => section.id !== favoritesSection.id),
      ...(createdTargetSection ? [targetSection] : []),
    ],
    items: kept,
    favorites: [...normalizeFavoriteRefs(config.favorites), ...refs],
  };
}
