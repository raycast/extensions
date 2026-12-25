import {
  MAX_DESCRIPTION_LENGTH,
  MAX_ICON_LENGTH,
  MAX_ITEMS,
  MAX_KEYWORD_LENGTH,
  MAX_KEYWORDS,
  MAX_SECTIONS,
  MAX_TITLE_LENGTH,
  CONFIG_VERSION,
  CONFIG_VERSIONS,
  ITEM_TYPES,
  type FavoriteRef,
  type HubConfig,
  type HubItem,
  type HubSection,
  type ItemType,
} from "./types";
import { migrateFavoritesSection, normalizeFavoriteRefs } from "./favorites";
import {
  buildExtensionDeeplink,
  isRaycastCommandDeeplink,
  isSafeExternalUrl,
  isScriptCommandDeeplink,
} from "./deeplinks";
import { normalizeOrder } from "./order";
import { newId } from "./ids";
import { normalizeAbsolutePath } from "../utils/paths";
import { collapseWhitespace, isRecord, slugify, splitList, truncate, uniqueCaseInsensitive } from "../utils/strings";

const MAX_CONFIG_BYTES = 1_000_000;
const MAX_ID_LENGTH = 128;
const MAX_WARNINGS = 60;

export interface ParseConfigOptions {
  now?: Date;
  generateId?: (prefix: "section" | "item") => string;
}

export interface ParseConfigSuccess {
  ok: true;
  config: HubConfig;
  warnings: string[];
}

export interface ParseConfigFailure {
  ok: false;
  error: string;
  warnings: string[];
}

export type ParseConfigResult = ParseConfigSuccess | ParseConfigFailure;

interface ParseContext {
  now: string;
  generateId: (prefix: "section" | "item") => string;
  warnings: string[];
}

function warn(context: ParseContext, message: string): void {
  if (context.warnings.length >= MAX_WARNINGS) {
    if (context.warnings.length === MAX_WARNINGS) context.warnings.push("More adjustments were made but not listed.");
    return;
  }
  context.warnings.push(message);
}

function text(value: unknown, maxLength: number, fallback = ""): string {
  if (typeof value !== "string") return fallback;
  const collapsed = collapseWhitespace(value);
  return collapsed.length > maxLength ? truncate(collapsed, maxLength) : collapsed;
}

function optionalText(value: unknown, maxLength: number): string | undefined {
  const parsed = typeof value === "string" ? collapseWhitespace(value) : "";
  if (!parsed) return undefined;
  return parsed.length > maxLength ? collapseWhitespace(parsed.slice(0, maxLength)) : parsed;
}

function parseStringList(value: unknown, maxItems: number, maxLength: number): string[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? splitList(value) : [];
  const strings = raw
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => truncate(collapseWhitespace(entry), maxLength))
    .filter(Boolean)
    .slice(0, maxItems);
  return uniqueCaseInsensitive(strings);
}

function parseTimestamp(value: unknown, fallback: string): string {
  if (typeof value !== "string" || !value.trim()) return fallback;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : fallback;
}

function parseOrder(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function isValidId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= MAX_ID_LENGTH && !value.includes("\0");
}

function isItemType(value: unknown): value is ItemType {
  return typeof value === "string" && (ITEM_TYPES as readonly string[]).includes(value);
}

function slugFromDeeplink(deeplink: string): string {
  try {
    const segment = new URL(deeplink).pathname.split("/").filter(Boolean).at(-1) ?? "";
    return decodeURIComponent(segment);
  } catch {
    return "";
  }
}

function uniqueGeneratedId(context: ParseContext, used: Set<string>): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const id = context.generateId("item");
    if (!used.has(id)) return id;
  }
  let fallback = `${context.generateId("item")}-${used.size + 1}`;
  while (used.has(fallback)) fallback += "-x";
  return fallback;
}

function uniqueSectionTitle(title: string, used: Set<string>): string {
  if (!used.has(title.toLocaleLowerCase())) {
    used.add(title.toLocaleLowerCase());
    return title;
  }
  let suffix = 2;
  while (used.has(`${title} (${suffix})`.toLocaleLowerCase())) suffix += 1;
  const next = `${title} (${suffix})`;
  used.add(next.toLocaleLowerCase());
  return next;
}

function parseSections(value: unknown, context: ParseContext): HubSection[] {
  const sections: HubSection[] = [];
  const usedIds = new Set<string>();
  const usedTitles = new Set<string>();

  if (!Array.isArray(value)) {
    warn(context, "Sections were missing; an empty section list was used.");
    return sections;
  }
  if (value.length > MAX_SECTIONS) {
    throw new Error(`The configuration contains more than ${MAX_SECTIONS} sections.`);
  }

  value.forEach((entry, index) => {
    if (!isRecord(entry)) {
      warn(context, `Section ${index + 1} was skipped because it is not an object.`);
      return;
    }
    const rawTitle = text(entry["title"], MAX_TITLE_LENGTH);
    if (!rawTitle) {
      warn(context, `Section ${index + 1} was skipped because its title is empty.`);
      return;
    }
    let id = isValidId(entry["id"]) ? entry["id"].trim() : context.generateId("section");
    if (usedIds.has(id)) {
      const replacement = context.generateId("section");
      warn(context, `Duplicate section id "${id}" was replaced with a new id for "${rawTitle}".`);
      id = replacement;
    }
    usedIds.add(id);
    const title = uniqueSectionTitle(rawTitle, usedTitles);
    if (title !== rawTitle) warn(context, `Duplicate section title "${rawTitle}" was renamed to "${title}".`);
    sections.push({
      id,
      title,
      icon: text(entry["icon"], MAX_ICON_LENGTH, "folder") || "folder",
      aliases: parseStringList(entry["aliases"], MAX_KEYWORDS, MAX_KEYWORD_LENGTH),
      order: parseOrder(entry["order"], index),
    });
  });

  return sections;
}

function parseTarget(
  type: ItemType,
  targetValue: unknown,
  title: string,
  context: ParseContext,
): HubItem["target"] | null {
  if (!isRecord(targetValue)) {
    warn(context, `"${title}" was skipped because its target is missing.`);
    return null;
  }

  switch (type) {
    case "application": {
      const path = normalizeAbsolutePath(targetValue["path"]);
      if (!path) {
        warn(context, `"${title}" was skipped because its application path is not absolute.`);
        return null;
      }
      if (!path.toLocaleLowerCase().endsWith(".app")) {
        warn(context, `"${title}" was skipped because its target is not a .app bundle.`);
        return null;
      }
      return {
        path,
        bundleId: optionalText(targetValue["bundleId"], 200),
      };
    }
    case "url": {
      const raw = typeof targetValue["url"] === "string" ? targetValue["url"].trim() : "";
      if (!raw || !isSafeExternalUrl(raw)) {
        warn(context, `"${title}" was skipped because its URL is invalid or unsafe.`);
        return null;
      }
      try {
        const protocol = new URL(raw).protocol.toLocaleLowerCase();
        if (protocol.startsWith("raycast")) {
          warn(context, `"${title}" uses a Raycast link as a URL; use the Raycast Command type instead.`);
          return null;
        }
      } catch {
        return null;
      }
      return { url: raw };
    }
    case "file": {
      const path = normalizeAbsolutePath(targetValue["path"]);
      if (!path) {
        warn(context, `"${title}" was skipped because its file path is not absolute.`);
        return null;
      }
      return {
        path,
        isDirectory: typeof targetValue["isDirectory"] === "boolean" ? targetValue["isDirectory"] : undefined,
      };
    }
    case "script-command": {
      const path = normalizeAbsolutePath(targetValue["path"]);
      if (!path) {
        warn(context, `"${title}" was skipped because its script path is not absolute.`);
        return null;
      }
      const deeplink = optionalText(targetValue["deeplink"], 1_000);
      if (deeplink && !isScriptCommandDeeplink(deeplink)) {
        warn(context, `"${title}" had an invalid script deeplink; it was ignored.`);
      }
      const slugCandidate =
        optionalText(targetValue["commandSlug"], 100) ??
        (deeplink && isScriptCommandDeeplink(deeplink) ? slugFromDeeplink(deeplink) : "");
      const fileStem =
        path
          .split("/")
          .at(-1)
          ?.replace(/\.[^.]+$/, "") ?? "";
      const commandSlug =
        slugCandidate && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slugCandidate)
          ? slugCandidate
          : slugify(title) || slugify(fileStem) || "script-command";
      return {
        path,
        commandSlug,
        deeplink: deeplink && isScriptCommandDeeplink(deeplink) ? deeplink : undefined,
        packageName: optionalText(targetValue["packageName"], 100),
      };
    }
    case "raycast-command": {
      const ownerOrAuthor = optionalText(targetValue["ownerOrAuthor"], 100);
      const extensionName = optionalText(targetValue["extensionName"], 100);
      const commandName = optionalText(targetValue["commandName"], 100);
      const rawDeeplink = optionalText(targetValue["deeplink"], 1_000);
      const deeplink = rawDeeplink && isRaycastCommandDeeplink(rawDeeplink) ? rawDeeplink : undefined;
      if (rawDeeplink && !deeplink) {
        warn(context, `"${title}" had an invalid Raycast deeplink; it was ignored.`);
      }
      if (ownerOrAuthor && extensionName && commandName) {
        return {
          ownerOrAuthor,
          extensionName,
          commandName,
          deeplink: deeplink ?? buildExtensionDeeplink(ownerOrAuthor, extensionName, commandName),
          extensionTitle: optionalText(targetValue["extensionTitle"], 200),
          commandTitle: optionalText(targetValue["commandTitle"], 200),
        };
      }
      if (deeplink) {
        return {
          deeplink,
          extensionTitle: optionalText(targetValue["extensionTitle"], 200),
          commandTitle: optionalText(targetValue["commandTitle"], 200),
        };
      }
      warn(context, `"${title}" was skipped because it has no verifiable command or deeplink.`);
      return null;
    }
  }
}

function parseItems(value: unknown, sections: readonly HubSection[], context: ParseContext): HubItem[] {
  if (!Array.isArray(value)) {
    warn(context, "Items were missing; the imported configuration has no items.");
    return [];
  }
  if (value.length > MAX_ITEMS) {
    throw new Error(`The configuration contains more than ${MAX_ITEMS} items.`);
  }

  const items: HubItem[] = [];
  const usedIds = new Set<string>();
  const usedTargets = new Set<string>();
  const validSectionIds = new Set(sections.map((section) => section.id));
  const fallbackSectionId = sections[0]?.id;
  let orphanCount = 0;
  let duplicateTargetCount = 0;

  value.forEach((entry, index) => {
    if (!isRecord(entry)) {
      warn(context, `Item ${index + 1} was skipped because it is not an object.`);
      return;
    }
    const type = entry["type"];
    if (!isItemType(type)) {
      warn(context, `Item ${index + 1} was skipped because its type is unsupported.`);
      return;
    }
    const title = text(entry["title"], MAX_TITLE_LENGTH);
    if (!title) {
      warn(context, `Item ${index + 1} was skipped because its title is empty.`);
      return;
    }
    let sectionId = isValidId(entry["sectionId"]) ? entry["sectionId"].trim() : "";
    if (!validSectionIds.has(sectionId)) {
      if (!fallbackSectionId) {
        warn(context, `"${title}" was skipped because no sections exist.`);
        return;
      }
      sectionId = fallbackSectionId;
      orphanCount += 1;
    }
    const target = parseTarget(type, entry["target"], title, context);
    if (!target) return;

    const targetKey = `${type}|${sectionId}|${JSON.stringify(target)}`;
    if (usedTargets.has(targetKey)) {
      duplicateTargetCount += 1;
      return;
    }
    usedTargets.add(targetKey);

    let id = isValidId(entry["id"]) ? entry["id"].trim() : context.generateId("item");
    if (usedIds.has(id)) {
      id = uniqueGeneratedId(context, usedIds);
      warn(context, `Duplicate item id was replaced for "${title}".`);
    }
    usedIds.add(id);

    const createdAt = parseTimestamp(entry["createdAt"], context.now);
    items.push({
      id,
      title,
      type,
      sectionId,
      icon: text(entry["icon"], MAX_ICON_LENGTH),
      description: text(entry["description"], MAX_DESCRIPTION_LENGTH),
      keywords: parseStringList(entry["keywords"], MAX_KEYWORDS, MAX_KEYWORD_LENGTH),
      aliases: parseStringList(entry["aliases"], MAX_KEYWORDS, MAX_KEYWORD_LENGTH),
      order: parseOrder(entry["order"], index),
      createdAt,
      updatedAt: parseTimestamp(entry["updatedAt"], createdAt),
      target,
    } as HubItem);
  });

  if (orphanCount > 0) {
    warn(context, `${orphanCount} item(s) pointed to a missing section and were moved to the first section.`);
  }
  if (duplicateTargetCount > 0) {
    warn(context, `${duplicateTargetCount} duplicate item(s) in the same section were skipped.`);
  }
  return items;
}

export function parseConfigValue(value: unknown, options: ParseConfigOptions = {}): ParseConfigResult {
  const now = (options.now ?? new Date()).toISOString();
  const context: ParseContext = {
    now,
    generateId: options.generateId ?? newId,
    warnings: [],
  };

  try {
    if (!isRecord(value)) {
      return { ok: false, error: "The configuration must be a JSON object.", warnings: [] };
    }
    const rawVersion = value["version"];
    if (typeof rawVersion !== "number" || !Number.isFinite(rawVersion) || !CONFIG_VERSIONS.includes(rawVersion)) {
      return {
        ok: false,
        error: `Unsupported configuration version ${String(rawVersion)}. This build supports versions ${CONFIG_VERSIONS.join(" and ")}.`,
        warnings: [],
      };
    }
    let sections = parseSections(value["sections"], context);

    if (sections.length === 0) {
      const imported: HubSection = {
        id: context.generateId("section"),
        title: "Imported",
        icon: "folder",
        aliases: [],
        order: 0,
      };
      sections = [imported];
      warn(context, 'No valid sections were found; an "Imported" section was created.');
    }

    const items = parseItems(value["items"], sections, context);
    const favorites: FavoriteRef[] = normalizeFavoriteRefs(value["favorites"]);
    const normalized = normalizeOrder(sections, items);

    let config: HubConfig = {
      version: CONFIG_VERSION,
      sections: normalized.sections,
      items: normalized.items,
      favorites,
      createdAt: parseTimestamp(value["createdAt"], now),
      updatedAt: parseTimestamp(value["updatedAt"], now),
    };

    if (rawVersion === 1) {
      config = migrateFavoritesSection({ ...config, favorites: [] });
      if (config.favorites.length > 0) {
        warn(context, `${config.favorites.length} favorite reference(s) were restored from the Favorites section.`);
      }
      config = { ...config, ...normalizeOrder(config.sections, config.items) };
    }

    return { ok: true, config, warnings: context.warnings };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "The configuration could not be parsed.",
      warnings: context.warnings,
    };
  }
}

export function parseConfigJson(textValue: string, options: ParseConfigOptions = {}): ParseConfigResult {
  if (typeof textValue !== "string" || !textValue.trim()) {
    return { ok: false, error: "The configuration is empty.", warnings: [] };
  }
  if (Buffer.byteLength(textValue, "utf8") > MAX_CONFIG_BYTES) {
    return { ok: false, error: "The configuration is larger than 1 MB.", warnings: [] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(textValue);
  } catch (error) {
    return {
      ok: false,
      error: `Invalid JSON: ${error instanceof Error ? error.message : "parse error"}`,
      warnings: [],
    };
  }
  return parseConfigValue(parsed, options);
}

export function serializeConfig(config: HubConfig): string {
  return JSON.stringify(config, null, 2);
}

export function configSummary(config: HubConfig): string {
  const sectionWord = config.sections.length === 1 ? "section" : "sections";
  const itemWord = config.items.length === 1 ? "item" : "items";
  return `${config.sections.length} ${sectionWord}, ${config.items.length} ${itemWord}`;
}
