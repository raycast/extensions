import { Cache } from "@raycast/api";
import { connectionScope } from "../api/client";
import { getExtensionPreferences } from "../api/instance";
import type {
  CustomFieldDef,
  Label,
  MeResponse,
  Note,
  Project,
  SavedView,
  Section,
  Task,
  TimeEntry,
  Workspace,
} from "../api/types";

export interface OpenTodoMetadataCache {
  me: MeResponse | null;
  workspaces: Workspace[];
  projects: Project[];
  sections: Section[];
  labels: Label[];
  updatedAt: number;
}

export interface OpenTodoCoreSnapshot {
  me: MeResponse | null;
  workspaces: Workspace[];
  projects: Project[];
  sections: Section[];
  labels: Label[];
  tasks: Task[];
  views: SavedView[];
  fields: CustomFieldDef[];
  notes: Note[];
  runningEntry: TimeEntry | null;
}

const raycastCache = new Cache({ namespace: "opentodo-v2" });

// Only My Tasks retires the pre-release caches that used token fragments.
// Widgets start concurrently and can race opening the same empty journal.
export function clearLegacyCaches() {
  const marker = "cleared-v1";
  try {
    if (raycastCache.has(marker)) return;
    for (const namespace of ["opentodo-v1", "opentodo-focus-v1"]) {
      const legacy = new Cache({ namespace });
      if (!legacy.isEmpty) legacy.clear();
    }
    raycastCache.set(marker, "1");
  } catch {
    // Retry on the next My Tasks launch without blocking the current cache.
  }
}

export function scopePrefix(): string {
  return connectionScope(getExtensionPreferences());
}

function metaKey(scope: string): string {
  return `meta::${scope}`;
}

function snapshotKey(includeDeleted: boolean, scope = scopePrefix()): string {
  return `snap-with-state::${includeDeleted ? "all" : "live"}::${scope}`;
}

const ACTIVE_WS_CACHE_KEY = "active-workspace-id";
const FOCUSED_TASK_CACHE_KEY = "focused-task-id";

export function readCachedActiveWorkspaceId(): string | undefined {
  return raycastCache.get(ACTIVE_WS_CACHE_KEY) || undefined;
}

export function writeCachedActiveWorkspaceId(workspaceId: string): void {
  raycastCache.set(ACTIVE_WS_CACHE_KEY, workspaceId);
}

export function readCachedFocusedTaskId(): string | undefined {
  return raycastCache.get(FOCUSED_TASK_CACHE_KEY) || undefined;
}

export function writeCachedFocusedTaskId(taskId: string | null): void {
  if (!taskId) {
    raycastCache.remove(FOCUSED_TASK_CACHE_KEY);
  } else {
    raycastCache.set(FOCUSED_TASK_CACHE_KEY, taskId);
  }
}

export function readCachedMetadata(
  scope = scopePrefix(),
): OpenTodoMetadataCache | undefined {
  const raw = raycastCache.get(metaKey(scope));
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as OpenTodoMetadataCache;
  } catch {
    return undefined;
  }
}

export function writeCachedMetadata(
  meta: Omit<OpenTodoMetadataCache, "updatedAt">,
  scope = scopePrefix(),
): void {
  try {
    const payload: OpenTodoMetadataCache = { ...meta, updatedAt: Date.now() };
    raycastCache.set(metaKey(scope), JSON.stringify(payload));
  } catch {
    // Ignore cache serialization/quota errors
  }
}

export function readCachedSnapshot(
  includeDeleted = false,
  scope = scopePrefix(),
): OpenTodoCoreSnapshot | undefined {
  const raw = raycastCache.get(snapshotKey(includeDeleted, scope));
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as OpenTodoCoreSnapshot;
  } catch {
    return undefined;
  }
}

type SnapshotUpdater = (prev: OpenTodoCoreSnapshot) => OpenTodoCoreSnapshot;

interface PendingOverlay {
  id: number;
  updater: SnapshotUpdater;
}

let nextOverlayId = 1;
const baseSnapshots = new Map<string, OpenTodoCoreSnapshot>();
const pendingOverlays = new Map<string, PendingOverlay[]>();

function computeEffectiveSnapshot(
  key: string,
  base: OpenTodoCoreSnapshot,
): OpenTodoCoreSnapshot {
  const overlays = pendingOverlays.get(key) ?? [];
  return overlays.reduce((acc, item) => item.updater(acc), base);
}

function persistEffectiveSnapshot(
  key: string,
  base: OpenTodoCoreSnapshot,
): void {
  const effective = computeEffectiveSnapshot(key, base);
  try {
    raycastCache.set(key, JSON.stringify(effective));
  } catch {
    // Ignore cache serialization/quota errors
  }
}

export function writeCachedSnapshot(
  snapshot: OpenTodoCoreSnapshot,
  includeDeleted = false,
  scope = scopePrefix(),
  snapshotScope = scope,
): void {
  const key = snapshotKey(includeDeleted, snapshotScope);
  baseSnapshots.set(key, snapshot);
  persistEffectiveSnapshot(key, snapshot);
  writeCachedMetadata(
    {
      me: snapshot.me,
      workspaces: snapshot.workspaces,
      projects: snapshot.projects,
      sections: snapshot.sections,
      labels: snapshot.labels,
    },
    scope,
  );
}

/**
 * Applies a confirmed snapshot mutation (after a server write succeeded) to the base snapshot
 * and reapplies any still-pending optimistic overlays on top so concurrent updates are preserved.
 */
export function patchCachedSnapshot(updater: SnapshotUpdater): void {
  for (const includeDeleted of [false, true]) {
    const key = snapshotKey(includeDeleted);
    const base = baseSnapshots.get(key) ?? readCachedSnapshot(includeDeleted);
    if (!base) continue;
    const nextBase = updater(base);
    baseSnapshots.set(key, nextBase);
    persistEffectiveSnapshot(key, nextBase);
  }
}

/**
 * Applies an optimistic overlay on top of the confirmed base snapshot and tracks it by ID.
 * - `commit()` folds this update into the confirmed base snapshot and removes the overlay.
 * - `rollback()` removes ONLY this overlay and recomputes from the latest base snapshot +
 *   all other active overlays, so rolling back a failed write never erases newer changes.
 */
export function applyOptimisticCachedSnapshot(
  updater: SnapshotUpdater,
  scope: string,
): {
  commit: (commitUpdater?: SnapshotUpdater) => void;
  rollback: () => void;
} {
  const id = nextOverlayId++;
  const touchedKeys: string[] = [];

  for (const includeDeleted of [false, true]) {
    const key = snapshotKey(includeDeleted, scope);
    let base = baseSnapshots.get(key);
    if (!base) {
      const stored = readCachedSnapshot(includeDeleted, scope);
      if (!stored) continue;
      base = stored;
      baseSnapshots.set(key, base);
    }
    const list = pendingOverlays.get(key) ?? [];
    list.push({ id, updater });
    pendingOverlays.set(key, list);
    touchedKeys.push(key);
    persistEffectiveSnapshot(key, base);
  }

  let settled = false;

  return {
    commit: (commitUpdater?: SnapshotUpdater) => {
      if (settled) return;
      settled = true;
      const finalUpdater = commitUpdater ?? updater;
      for (const key of touchedKeys) {
        const list = pendingOverlays.get(key) ?? [];
        const remaining = list.filter((item) => item.id !== id);
        if (remaining.length > 0) pendingOverlays.set(key, remaining);
        else pendingOverlays.delete(key);

        const base = baseSnapshots.get(key);
        if (!base) continue;
        const nextBase = finalUpdater(base);
        baseSnapshots.set(key, nextBase);
        persistEffectiveSnapshot(key, nextBase);
      }
    },
    rollback: () => {
      if (settled) return;
      settled = true;
      for (const key of touchedKeys) {
        const list = pendingOverlays.get(key) ?? [];
        const remaining = list.filter((item) => item.id !== id);
        if (remaining.length > 0) pendingOverlays.set(key, remaining);
        else pendingOverlays.delete(key);

        const base = baseSnapshots.get(key);
        if (!base) continue;
        persistEffectiveSnapshot(key, base);
      }
    },
  };
}
