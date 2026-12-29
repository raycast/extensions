import { formatKeys } from "./key-display";
import { UNCATEGORIZED } from "./types";
import type { Shortcut } from "./types";

export function generateId(): string {
  return crypto.randomUUID();
}

export function categoryExists(categories: string[], value: string): boolean {
  const v = value.trim().toLowerCase();
  return v.length > 0 && categories.some((c) => c.trim().toLowerCase() === v);
}

export function resolveCategory(selected: string, picked: boolean, filter: string, existing: string[]): string {
  const typed = filter.trim();
  const match = existing.find((c) => c.trim().toLowerCase() === typed.toLowerCase());
  if (typed && match) return match;
  if (typed && !picked) return typed;
  return selected.trim() || UNCATEGORIZED;
}

export function normalizeShortcut(value: unknown): Shortcut {
  const src = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;

  const title = typeof src.title === "string" ? src.title.trim() : "";
  const keys = typeof src.keys === "string" ? src.keys.trim() : "";

  const tags = Array.isArray(src.tags)
    ? src.tags.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
    : [];

  return {
    id: typeof src.id === "string" && src.id.length > 0 ? src.id : generateId(),
    category: typeof src.category === "string" && src.category.trim().length > 0 ? src.category.trim() : UNCATEGORIZED,
    app: typeof src.app === "string" && src.app.trim().length > 0 ? src.app.trim() : undefined,
    appBundleId:
      typeof src.appBundleId === "string" && src.appBundleId.trim().length > 0 ? src.appBundleId.trim() : undefined,
    title,
    keys,
    tags: tags.length > 0 ? tags : undefined,
    pinned: src.pinned === true || undefined,
    source: src.source === "discover" ? "discover" : undefined,
    sourceFile: typeof src.sourceFile === "string" && src.sourceFile.length > 0 ? src.sourceFile : undefined,
  };
}

export function movePinnedShortcut(items: Shortcut[], id: string, neighborId: string): Shortcut[] {
  const from = items.findIndex((s) => s.pinned && s.id === id);
  const to = items.findIndex((s) => s.pinned && s.id === neighborId);
  if (from < 0 || to < 0 || from === to) return items;
  const moved = items[from];
  const reordered = items.filter((_, index) => index !== from);
  const neighborIndex = reordered.findIndex((s) => s.id === neighborId);
  reordered.splice(from < to ? neighborIndex + 1 : neighborIndex, 0, moved);
  return reordered;
}

export function validateShortcut(value: unknown): string | undefined {
  const src = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  if (typeof src.title !== "string" || src.title.trim().length === 0) return "Title is required";
  if (typeof src.keys !== "string" || src.keys.trim().length === 0) return "Keys are required";
  return undefined;
}

export function parseJsonImport(text: string): Shortcut[] {
  const parsed = JSON.parse(text) as unknown;

  const source = Array.isArray(parsed) ? parsed : [parsed];
  if (source.length === 0) return [];

  const errors: string[] = [];
  const items: Shortcut[] = [];

  source.forEach((entry, i) => {
    const error = validateShortcut(entry);
    if (error) {
      errors.push(`Row ${i + 1}: ${error}`);
      return;
    }
    items.push({ ...normalizeShortcut(entry), id: generateId() });
  });

  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }

  return items;
}

export function distinctCategories(items: Shortcut[]): string[] {
  const seen = new Set<string>();
  for (const item of items) if (item.category && item.category !== UNCATEGORIZED) seen.add(item.category);
  return [...seen].sort();
}

export interface MergeResult {
  added: Shortcut[];
  skipped: number;
}

export function normalizeKeyPart(v: string): string {
  return formatKeys(v).toLowerCase().replace(/\s+/g, " ").trim();
}

function normalizeTitle(v: string): string {
  return v.toLowerCase().replace(/\s+/g, " ").trim();
}

function normalizeAppName(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function sameApp(
  a: Pick<Shortcut, "app" | "appBundleId" | "category">,
  b: Pick<Shortcut, "app" | "appBundleId" | "category">
): boolean {
  const aBundle = normalizeAppName(a.appBundleId);
  const bBundle = normalizeAppName(b.appBundleId);
  if (aBundle && bBundle) return aBundle === bBundle;
  const aExplicit = normalizeAppName(a.app);
  const bExplicit = normalizeAppName(b.app);
  if (aExplicit || bExplicit) {
    const aName = aExplicit || normalizeAppName(a.category);
    const bName = bExplicit || normalizeAppName(b.category);
    return Boolean(aName && bName && aName === bName);
  }
  if (aBundle || bBundle) return aBundle === bBundle;
  return true;
}

export function isDuplicate(candidate: Shortcut, existing: Shortcut[]): boolean {
  const title = normalizeTitle(candidate.title);
  const keys = normalizeKeyPart(candidate.keys);
  return existing.some(
    (e) => sameApp(candidate, e) && normalizeTitle(e.title) === title && normalizeKeyPart(e.keys) === keys
  );
}

export function mergeShortcuts(existing: Shortcut[], incoming: Shortcut[]): MergeResult {
  let skipped = 0;
  const added: Shortcut[] = [];
  for (const item of incoming) {
    if (isDuplicate(item, existing) || isDuplicate(item, added)) {
      skipped++;
      continue;
    }
    added.push(item);
  }
  return { added, skipped };
}
