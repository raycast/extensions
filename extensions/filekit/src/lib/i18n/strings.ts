/**
 * Shared user-facing text, in one place so FileKit can be translated later. Only English ships today
 * (Raycast doesn't expose a language setting to extensions yet). Placeholders use {name}.
 * New shared messages go here; one-off text in a single view can stay inline until translation starts.
 */
export const en = {
  "error.generic": "Something went wrong",
  "error.readOnly": "Can't write to {dir}",
  "error.readOnly.hint": "Pick another folder or check its permissions.",
  "error.missing": "{dir} no longer exists",
  "task.cancelled": "Cancelled",
  "task.created": "Created {what}",
  "task.nothingCreated": "Nothing was created",
  "task.skippedExisting": "Skipped: the output already exists",
  "task.failed": "{title} failed",
  "action.showInFinder": "Show in Finder",
  "action.open": "Open",
  "action.cancel": "Cancel",
  "storage.damaged.title": "Some FileKit data couldn't be read",
  "storage.damaged.message": "“{key}” started fresh because {reason}. The original was kept (as {key}.damaged).",
  "storage.reason.unreadable": "it was damaged",
  "storage.reason.unsafe": "it contained unsafe data",
  "storage.reason.newer-version": "a newer FileKit saved it",
  "storage.reason.not-migratable": "it couldn't be upgraded",
  "storage.reason.invalid": "it no longer looked right",
} as const;

export type StringKey = keyof typeof en;
type Table = Record<StringKey, string>;

const tables: Record<string, Table> = { en };
let active: Table = en;

/** Switches the language (falls back to English for unknown languages and missing strings). */
export function setLanguage(code: string): void {
  active = tables[code.split(/[-_]/)[0]] ?? en;
}

/** The text for a key, with {placeholders} filled in. Unknown placeholders are left as they are. */
export function t(key: StringKey, vars: Record<string, string | number> = {}): string {
  const text = active[key] ?? en[key];
  return text.replace(/\{(\w+(?:-\w+)*)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

/** Placeholder names in a string, for checking translations. */
export function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+(?:-\w+)*)\}/g)].map((m) => m[1]).sort();
}
