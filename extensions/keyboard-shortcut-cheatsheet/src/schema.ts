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

const characters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const keyNames = [
  "Forward Delete",
  "Page Down",
  "Page Up",
  "Backspace",
  "Caps Lock",
  "Escape",
  "Esc",
  "Return",
  "Enter",
  "Space",
  "Tab",
  "Delete",
  "Home",
  "End",
  "Command",
  "Control",
  "Option",
  "Shift",
  "Hyper",
  "Cmd",
  "Ctrl",
  "Alt",
  "Windows",
  "Win",
  ...Array.from({ length: 35 }, (_, i) => `F${35 - i}`),
];
const compactKeyName = (name: string) => name.replace(/\s+/g, "").toLowerCase();
const namedKeys = new Map(keyNames.map((name) => [compactKeyName(name), name]));
const keyNamePattern = new RegExp(`(${[...namedKeys.keys()].join("|")})`, "i");

export function formatKeyInput(text: string): string {
  // Earlier keystrokes may already be spaced: typing 'c' after 'E s' must still form 'Esc'.
  return text
    .replace(/\s+/g, "")
    .split(keyNamePattern)
    .flatMap((part, index) =>
      index % 2 ? [namedKeys.get(part.toLowerCase())!] : Array.from(characters.segment(part), ({ segment }) => segment)
    )
    .join(" ");
}

export function keycapLabels(keys: string): string[] {
  return keys.split(/\s+\+\s+/).flatMap((part) =>
    part
      .split(/([⇪⇧⌃⌥⌘])/)
      .map((key) => key.trim())
      .filter(Boolean)
  );
}

export function formatTagField(tags?: string[]): string {
  return tags?.join("\n") ?? "";
}

export function parseTagField(text: string): string[] | undefined {
  const tags = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return tags.length ? tags : undefined;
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
    title,
    keys,
    tags: tags.length > 0 ? tags : undefined,
    pinned: src.pinned === true || undefined,
    source: src.source === "discover" ? "discover" : undefined,
    sourceFile: typeof src.sourceFile === "string" && src.sourceFile.length > 0 ? src.sourceFile : undefined,
  };
}

export function swapPinnedShortcuts(items: Shortcut[], id: string, neighborId: string): Shortcut[] {
  const from = items.findIndex((s) => s.pinned && s.id === id);
  const to = items.findIndex((s) => s.pinned && s.id === neighborId);
  if (from < 0 || to < 0 || from === to) return items;
  const reordered = [...items];
  [reordered[from], reordered[to]] = [items[to], items[from]];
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

function normalizeKeyPart(v: string): string {
  return v.toLowerCase().replace(/\s+/g, " ").trim();
}

export function isDuplicate(candidate: Shortcut, existing: Shortcut[]): boolean {
  const title = normalizeKeyPart(candidate.title);
  const keys = normalizeKeyPart(candidate.keys);
  return existing.some((e) => normalizeKeyPart(e.title) === title && normalizeKeyPart(e.keys) === keys);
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
