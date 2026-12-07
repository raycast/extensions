import { Cache } from "@raycast/api";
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

const raycastCache = new Cache({ namespace: "opentodo-v1" });

function scopePrefix(): string {
  try {
    const prefs = getExtensionPreferences();
    const url = (prefs.serverUrl || "").trim().replace(/\/+$/, "");
    const tokenHint = (prefs.apiToken || "").trim().slice(0, 12);
    return `${url}::${tokenHint}`;
  } catch {
    return "default";
  }
}

function metaKey(): string {
  return `meta::${scopePrefix()}`;
}

function snapshotKey(includeDeleted: boolean): string {
  return `snap::${includeDeleted ? "all" : "live"}::${scopePrefix()}`;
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

export function readCachedMetadata(): OpenTodoMetadataCache | undefined {
  const raw = raycastCache.get(metaKey());
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as OpenTodoMetadataCache;
  } catch {
    return undefined;
  }
}

export function writeCachedMetadata(
  meta: Omit<OpenTodoMetadataCache, "updatedAt">,
): void {
  try {
    const payload: OpenTodoMetadataCache = { ...meta, updatedAt: Date.now() };
    raycastCache.set(metaKey(), JSON.stringify(payload));
  } catch {
    // Ignore cache serialization/quota errors
  }
}

export function readCachedSnapshot(
  includeDeleted = false,
): OpenTodoCoreSnapshot | undefined {
  const raw = raycastCache.get(snapshotKey(includeDeleted));
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as OpenTodoCoreSnapshot;
  } catch {
    return undefined;
  }
}

export function writeCachedSnapshot(
  snapshot: OpenTodoCoreSnapshot,
  includeDeleted = false,
): void {
  try {
    raycastCache.set(snapshotKey(includeDeleted), JSON.stringify(snapshot));
    writeCachedMetadata({
      me: snapshot.me,
      workspaces: snapshot.workspaces,
      projects: snapshot.projects,
      sections: snapshot.sections,
      labels: snapshot.labels,
    });
  } catch {
    // Ignore cache serialization/quota errors
  }
}

/**
 * Optimistically patches the cached snapshot synchronously so cross-command navigation
 * (e.g., Quick Add / Create Task -> My Tasks) reflects changes immediately on frame 0.
 * Returns a rollback function that restores the previous cached snapshots if the API call fails.
 */
export function patchCachedSnapshot(
  updater: (prev: OpenTodoCoreSnapshot) => OpenTodoCoreSnapshot,
): () => void {
  const previous = new Map<boolean, string | undefined>();
  for (const includeDeleted of [false, true]) {
    const key = snapshotKey(includeDeleted);
    const prevRaw = raycastCache.get(key);
    previous.set(includeDeleted, prevRaw);
    const existing = readCachedSnapshot(includeDeleted);
    if (!existing) continue;
    const next = updater(existing);
    try {
      raycastCache.set(key, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return () => {
    for (const [includeDeleted, prevRaw] of previous.entries()) {
      const key = snapshotKey(includeDeleted);
      try {
        if (prevRaw === undefined) {
          raycastCache.remove(key);
        } else {
          raycastCache.set(key, prevRaw);
        }
      } catch {
        // Ignore
      }
    }
  };
}
