import { createHash } from "crypto";
import { Cache, LocalStorage } from "@raycast/api";
import { ArcaData } from "./shared";

export type ScopeFilter = { mode: "all" } | { mode: "specific"; ids: number[] };
export type PriorityFilter = { mode: "all" } | { mode: "specific"; values: string[] };
export type WorkspaceFilter = ScopeFilter;
export type ListFilter = ScopeFilter;
export type StatusFilter = ScopeFilter;
export type LabelFilter = ScopeFilter;
export type WidgetFilter = {
  workspaces: ScopeFilter;
  lists: ScopeFilter;
  statuses: ScopeFilter;
  priorities: PriorityFilter;
  labels: ScopeFilter;
};

export const WIDGET_OPTIONS = [
  { name: "planned-tasks", title: "Planned Tasks" },
  { name: "my-tasks", title: "My Tasks" },
  { name: "task-pulse", title: "Task Pulse" },
  { name: "today", title: "Today" },
  { name: "upcoming-load", title: "Upcoming Load" },
  { name: "task-breakdown", title: "Task Breakdown" },
  { name: "next-deadline", title: "Next Deadline" },
] as const;

const STORAGE_PREFIX = "widget-filter:";
const CACHE_PREFIX = "widget-filter-state:";
const LEGACY_CACHE_PREFIX = "widget-filter:";
const LEGACY_WORKSPACE_PREFIX = "widget-workspace-filter:";
const cache = new Cache();

function accountFingerprint(apiKey: string): string {
  return createHash("sha256").update(apiKey.trim()).digest("hex").slice(0, 16);
}

function storageKey(apiKey: string, widgetName: string): string {
  return `${STORAGE_PREFIX}${accountFingerprint(apiKey)}:${widgetName}`;
}

function legacyStorageKey(widgetName: string): string {
  return `${STORAGE_PREFIX}${widgetName}`;
}

function cacheKey(apiKey: string, widgetName: string): string {
  return `${CACHE_PREFIX}${accountFingerprint(apiKey)}:${widgetName}`;
}

function legacyCacheKey(widgetName: string): string {
  return `${LEGACY_CACHE_PREFIX}${widgetName}`;
}

function legacyWorkspaceKey(widgetName: string): string {
  return `${LEGACY_WORKSPACE_PREFIX}${widgetName}`;
}

function defaultWidgetFilter(): WidgetFilter {
  return {
    workspaces: { mode: "all" },
    lists: { mode: "all" },
    statuses: { mode: "all" },
    priorities: { mode: "all" },
    labels: { mode: "all" },
  };
}

function parseScope(value: unknown): ScopeFilter {
  if (value && typeof value === "object") {
    const candidate = value as { mode?: string; ids?: unknown };
    if (candidate.mode === "specific" && Array.isArray(candidate.ids)) {
      const ids = candidate.ids.map(Number).filter(Number.isFinite);
      if (ids.length > 0) return { mode: "specific", ids };
    }
  }
  return { mode: "all" };
}

function parsePriorityFilter(value: unknown): PriorityFilter {
  if (value && typeof value === "object") {
    const candidate = value as { mode?: string; values?: unknown };
    if (candidate.mode === "specific" && Array.isArray(candidate.values)) {
      const values = candidate.values.map(String).filter(Boolean);
      if (values.length > 0) return { mode: "specific", values };
    }
  }
  return { mode: "all" };
}

function parseWidgetFilter(raw: string | undefined | null): WidgetFilter | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as {
      workspaces?: unknown;
      lists?: unknown;
      statuses?: unknown;
      priorities?: unknown;
      labels?: unknown;
    };
    return {
      workspaces: parseScope(parsed.workspaces),
      lists: parseScope(parsed.lists),
      statuses: parseScope(parsed.statuses),
      priorities: parsePriorityFilter(parsed.priorities),
      labels: parseScope(parsed.labels),
    };
  } catch {
    return null;
  }
}

function parseLegacyWorkspaceFilter(raw: string | undefined | null): WidgetFilter | null {
  if (!raw) return null;
  try {
    return {
      ...defaultWidgetFilter(),
      workspaces: parseScope(JSON.parse(raw)),
    };
  } catch {
    return null;
  }
}

/** Synchronous cached snapshot for initial render and live subscriber updates. */
export function getCachedWidgetFilter(apiKey: string | undefined, widgetName: string): WidgetFilter {
  if (!apiKey) return defaultWidgetFilter();
  return parseWidgetFilter(cache.get(cacheKey(apiKey, widgetName))) ?? defaultWidgetFilter();
}

/** Reads the durable, account-scoped filter from LocalStorage, migrating legacy entries. */
export async function loadWidgetFilter(apiKey: string, widgetName: string): Promise<WidgetFilter> {
  const storedRaw = await LocalStorage.getItem<string>(storageKey(apiKey, widgetName));
  if (storedRaw != null) {
    const stored = parseWidgetFilter(storedRaw);
    if (!stored) throw new Error("Saved widget filters could not be read.");
    cache.set(cacheKey(apiKey, widgetName), storedRaw);
    return stored;
  }

  const legacyLocalRaw = await LocalStorage.getItem<string>(legacyStorageKey(widgetName));
  const legacy =
    parseWidgetFilter(legacyLocalRaw) ??
    parseLegacyWorkspaceFilter(legacyLocalRaw) ??
    parseWidgetFilter(cache.get(legacyCacheKey(widgetName))) ??
    parseLegacyWorkspaceFilter(cache.get(legacyWorkspaceKey(widgetName)));
  if (legacy) {
    await persistWidgetFilter(apiKey, widgetName, legacy);
    return legacy;
  }

  const fallback = defaultWidgetFilter();
  cache.set(cacheKey(apiKey, widgetName), JSON.stringify(fallback));
  return fallback;
}

async function persistWidgetFilter(apiKey: string, widgetName: string, filter: WidgetFilter): Promise<void> {
  const raw = JSON.stringify(filter);
  await LocalStorage.setItem(storageKey(apiKey, widgetName), raw);
  cache.set(cacheKey(apiKey, widgetName), raw);
  await LocalStorage.removeItem(legacyStorageKey(widgetName));
  cache.remove(legacyCacheKey(widgetName));
  cache.remove(legacyWorkspaceKey(widgetName));
}

export async function setWidgetFilter(apiKey: string, widgetName: string, filter: WidgetFilter): Promise<void> {
  await persistWidgetFilter(apiKey, widgetName, filter);
}

export function subscribeWidgetFilter(apiKey: string, widgetName: string, listener: () => void): () => void {
  const key = cacheKey(apiKey, widgetName);
  return cache.subscribe((changedKey) => {
    if (changedKey === key) listener();
  });
}

export function filterTasksByWidgetFilter(data: ArcaData, filter: WidgetFilter): ArcaData {
  let result = data;

  if (filter.workspaces.mode === "specific") {
    const selectedIds = new Set(filter.workspaces.ids);
    const selected = data.workspaces.filter((workspace) => selectedIds.has(workspace.id));
    if (selected.length === 0) {
      return { ...data, workspaces: [], slugMap: new Map(), tasks: [] };
    }
    result = {
      ...data,
      workspaces: selected,
      slugMap: new Map(selected.map((workspace) => [workspace.id, workspace.slug])),
      tasks: data.tasks.filter((task) => selectedIds.has(task.workspace_id)),
    };
  }

  if (filter.lists.mode === "specific") {
    const listIds = new Set(filter.lists.ids);
    result = {
      ...result,
      tasks: result.tasks.filter((task) => task.list_id != null && listIds.has(task.list_id)),
    };
  }

  if (filter.statuses.mode === "specific") {
    const statusIds = new Set(filter.statuses.ids);
    result = {
      ...result,
      tasks: result.tasks.filter((task) => task.status != null && statusIds.has(task.status.id)),
    };
  }

  if (filter.priorities.mode === "specific") {
    const priorities = new Set(filter.priorities.values.map((value) => value.toLowerCase()));
    result = {
      ...result,
      tasks: result.tasks.filter((task) => priorities.has((task.priority || "none").toLowerCase())),
    };
  }

  if (filter.labels.mode === "specific") {
    const labelIds = new Set(filter.labels.ids);
    result = {
      ...result,
      tasks: result.tasks.filter((task) => task.labels?.some((label) => labelIds.has(label.id)) ?? false),
    };
  }

  return result;
}
