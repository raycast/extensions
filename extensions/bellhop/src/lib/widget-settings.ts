/**
 * Widget visibility is a local presentation choice. This module deliberately
 * knows nothing about deleting records or changing the app protection list.
 */
import type { NotificationSource } from "./engine.ts";
import type { AppGroup } from "./groups.ts";
import { identifierKey, normalizeIdentifiers } from "./identifiers.ts";
import type { Rule } from "./rules.ts";
import type { InstalledApplications } from "../applications.ts";

/**
 * Display filters for Root Search. A saved group is a separate choice identified by its
 * stable ID.
 */
export const scopes = {
  pinned: "Pinned Apps Only",
  first: "Pinned Apps First",
  all: "All Apps",
  kept: "Protected Apps",
  ready: "Unprotected Apps",
} as const;
/**
 * Manual ordering follows the pin list. The other choices order within the pinned and
 * unpinned partitions.
 */
export const sorts = {
  manual: "Pinned Order",
  count: "Most Notifications",
  recent: "Most Recent",
  name: "App Name",
} as const;
/** The two list layouts provided by the Raycast widget renderer. */
export const layouts = { rows: "Rows", tiles: "Tiles" } as const;

/** Pinned and hidden members are disjoint, unique and case-insensitive. */
export interface WidgetSettings {
  version: 1;
  pins: string[];
  hidden: string[];
  scope: keyof typeof scopes | "group";
  groupId?: string;
  sort: keyof typeof sorts;
  layout: keyof typeof layouts;
  showQuiet: boolean;
  showAge: boolean;
  totalsOnly: boolean;
}

/** Every change is an idempotent request against the latest saved settings. */
export type WidgetEdit =
  | { kind: "pin" | "unpin" | "hide" | "restore" | "moveFirst"; id: string }
  | { kind: "scope"; value: keyof typeof scopes }
  | { kind: "group"; id: string }
  | { kind: "sort"; value: keyof typeof sorts }
  | { kind: "layout"; value: keyof typeof layouts }
  | { kind: "showQuiet" | "showAge" | "totalsOnly"; value: boolean };

/** Thrown for an invalid filter rather than falling back to a broader audience. */
export class InvalidWidgetSettings extends Error {
  constructor() {
    super("Bellhop could not read this widget’s display settings.");
  }
}

/** A new card displays counts until someone chooses to reveal or pin apps. */
export function defaultWidgetSettings(): WidgetSettings {
  return {
    version: 1,
    pins: [],
    hidden: [],
    scope: "all",
    sort: "manual",
    layout: "rows",
    showQuiet: true,
    showAge: true,
    totalsOnly: true,
  };
}

/**
 * Require unique identifiers already in canonical storage form, without silently
 * dropping invalid input.
 */
function validIds(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false;
  const ids = normalizeIdentifiers(value);
  return ids.length === value.length && ids.every((id, i) => id === value[i]);
}

/**
 * Reject unknown modes, conflicting pin and hide entries, or an incomplete group
 * reference.
 */
function validSettings(v: unknown): v is WidgetSettings {
  if (!v || typeof v !== "object") return false;
  const data = v as Record<string, unknown>;
  if (data.version !== 1 || !validIds(data.pins) || !validIds(data.hidden))
    return false;
  const pins = new Set(data.pins.map(identifierKey));
  return (
    !data.hidden.some((id) => pins.has(identifierKey(id))) &&
    (data.scope === "group"
      ? typeof data.groupId === "string" && Boolean(data.groupId)
      : typeof data.scope === "string" &&
        Object.hasOwn(scopes, data.scope) &&
        data.groupId === undefined) &&
    typeof data.sort === "string" &&
    Object.hasOwn(sorts, data.sort) &&
    typeof data.layout === "string" &&
    Object.hasOwn(layouts, data.layout) &&
    typeof data.showQuiet === "boolean" &&
    typeof data.showAge === "boolean" &&
    typeof data.totalsOnly === "boolean"
  );
}

/** Only an absent key is a first installation. Invalid JSON is not an empty pin list. */
export function parseWidgetSettings(raw: string | undefined): WidgetSettings {
  if (raw === undefined) return defaultWidgetSettings();
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    throw new InvalidWidgetSettings();
  }
  if (!validSettings(v)) throw new InvalidWidgetSettings();
  return v;
}

/**
 * Remove every matching casing of a single identifier while keeping the relative order
 * of other pins.
 */
function without(ids: string[], id: string): string[] {
  return ids.filter((x) => identifierKey(x) !== identifierKey(id));
}

/**
 * A pin both restores a hidden sender and adds it to the chosen audience.
 * Only explicit view changes reveal names. An empty pinned view stays empty.
 */
export function changeWidgetSettings(
  old: WidgetSettings,
  edit: WidgetEdit,
): WidgetSettings {
  if (
    "id" in edit &&
    (!edit.id || normalizeIdentifiers([edit.id])[0] !== edit.id)
  )
    throw new InvalidWidgetSettings();
  const next = { ...old };
  switch (edit.kind) {
    case "pin":
      next.hidden = without(old.hidden, edit.id);
      if (!old.pins.some((id) => identifierKey(id) === identifierKey(edit.id)))
        next.pins = [...old.pins, edit.id];
      break;
    case "unpin":
      next.pins = without(old.pins, edit.id);
      break;
    case "hide":
      next.pins = without(old.pins, edit.id);
      if (
        !old.hidden.some((id) => identifierKey(id) === identifierKey(edit.id))
      )
        next.hidden = [...old.hidden, edit.id];
      break;
    case "restore":
      next.hidden = without(old.hidden, edit.id);
      break;
    case "moveFirst":
      if (old.pins.some((x) => identifierKey(x) === identifierKey(edit.id)))
        next.pins = [edit.id, ...without(old.pins, edit.id)];
      break;
    case "scope":
      next.scope = edit.value;
      delete next.groupId;
      next.totalsOnly = false;
      break;
    case "group":
      next.scope = "group";
      next.groupId = edit.id;
      next.totalsOnly = false;
      break;
    case "sort":
      next.sort = edit.value;
      break;
    case "layout":
      next.layout = edit.value;
      break;
    case "showAge":
    case "showQuiet":
    case "totalsOnly":
      next[edit.kind] = edit.value;
      break;
  }
  if (!validSettings(next)) throw new InvalidWidgetSettings();
  return next;
}

/** One card row. An idle pin has no archive, while an archive-only count is unknown. */
export interface WidgetSource extends NotificationSource {
  label: string;
  path?: string;
  pinned: boolean;
  protected: boolean;
}

/** Resolve only the requested audience, before computing any labels, counts or overflow. */
export function visibleSources(
  sources: NotificationSource[],
  rules: Rule[],
  groups: AppGroup[],
  apps: InstalledApplications,
  config: WidgetSettings,
): WidgetSource[] {
  const pins = new Map(config.pins.map((id, i) => [identifierKey(id), i]));
  const hidden = new Set(config.hidden.map(identifierKey));
  const kept = new Set(rules.map((rule) => identifierKey(rule.identifier)));
  const group = new Set(
    groups.find((g) => g.id === config.groupId)?.apps.map(identifierKey),
  );
  const rows = new Map(sources.map((s) => [identifierKey(s.identifier), s]));
  if (
    config.showQuiet &&
    (config.scope === "pinned" || config.scope === "first")
  ) {
    for (const identifier of config.pins)
      if (!rows.has(identifierKey(identifier)))
        rows.set(identifierKey(identifier), {
          identifier,
          notifications: 0,
          hasDeliveredArchive: false,
        });
  }
  const result: WidgetSource[] = [];
  for (const [key, source] of rows) {
    if (hidden.has(key)) continue;
    if (config.scope === "pinned" && !pins.has(key)) continue;
    if (config.scope === "group" && !group.has(key)) continue;
    if (config.scope === "kept" && !kept.has(key)) continue;
    if (config.scope === "ready" && kept.has(key)) continue;
    const installed = apps.get(key);
    result.push({
      ...source,
      label: installed?.name ?? (source.identifier || "Unknown Source"),
      path: installed?.path,
      pinned: pins.has(key),
      protected: kept.has(key),
    });
  }
  return result.sort((a, b) => {
    if (config.scope === "pinned" || config.scope === "first") {
      const order =
        (pins.get(identifierKey(a.identifier)) ?? pins.size) -
        (pins.get(identifierKey(b.identifier)) ?? pins.size);
      if (config.sort === "manual" && order) return order;
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    }
    const diff =
      config.sort === "count" || config.sort === "manual"
        ? b.notifications - a.notifications
        : config.sort === "recent"
          ? (b.latest ?? 0) - (a.latest ?? 0)
          : 0;
    return (
      diff ||
      a.label.localeCompare(b.label) ||
      identifierKey(a.identifier).localeCompare(identifierKey(b.identifier))
    );
  });
}

/**
 * Count labels may be lower bounds. Omit the protection ratio if any archive has unknown
 * cardinality.
 */
export interface WidgetTotals {
  waiting: string;
  ready: string;
  kept: string;
  apps: number;
  protectedShare?: number;
}

/** Only count known records. Preserve a lower bound when any archive is uncounted. */
export function widgetTotals(rows: WidgetSource[]): WidgetTotals {
  let kept = 0,
    ready = 0,
    apps = 0,
    unknownKept = false,
    unknownReady = false;
  for (const row of rows) {
    if (row.notifications === 0 && !row.hasDeliveredArchive) continue;
    apps++;
    if (row.protected) {
      kept += row.notifications;
      unknownKept ||= !row.notifications;
    } else {
      ready += row.notifications;
      unknownReady ||= !row.notifications;
    }
  }
  const label = (n: number, unknown: boolean): string =>
    unknown ? (n > 0 ? n + "+" : "—") : String(n);
  const partial = unknownKept || unknownReady;
  return {
    waiting: label(ready + kept, partial),
    ready: label(ready, unknownReady),
    kept: label(kept, unknownKept),
    apps,
    protectedShare:
      partial || kept + ready === 0 ? undefined : kept / (kept + ready),
  };
}
