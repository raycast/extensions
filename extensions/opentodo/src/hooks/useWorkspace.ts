import { LocalStorage } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useMemo } from "react";
import { getExtensionPreferences } from "../api/instance";
import type { Workspace } from "../api/types";
import {
  readCachedActiveWorkspaceId,
  readCachedFocusedTaskId,
  writeCachedActiveWorkspaceId,
  writeCachedFocusedTaskId,
} from "../lib/cache";
import {
  ALL_WORKSPACES_ID,
  resolveWorkspaceSelection,
} from "../lib/workspaces";

const ACTIVE_WORKSPACE_KEY = "opentodo:active-workspace-id";
const FOCUSED_TASK_KEY = "opentodo:focused-task-id";

export async function getStoredWorkspaceId(): Promise<string | undefined> {
  const cached = readCachedActiveWorkspaceId();
  if (cached) return cached;
  const val = await LocalStorage.getItem<string>(ACTIVE_WORKSPACE_KEY);
  if (val) writeCachedActiveWorkspaceId(val);
  return val;
}

export async function setStoredWorkspaceId(workspaceId: string): Promise<void> {
  writeCachedActiveWorkspaceId(workspaceId);
  await LocalStorage.setItem(ACTIVE_WORKSPACE_KEY, workspaceId);
}

export function getCachedFocusedTaskIdSync(): string | undefined {
  return readCachedFocusedTaskId();
}

export async function getFocusedTaskId(): Promise<string | undefined> {
  const cached = readCachedFocusedTaskId();
  if (cached) return cached;
  const val = await LocalStorage.getItem<string>(FOCUSED_TASK_KEY);
  if (val) writeCachedFocusedTaskId(val);
  return val;
}

export async function setFocusedTaskId(taskId: string | null): Promise<void> {
  writeCachedFocusedTaskId(taskId);
  if (!taskId) {
    await LocalStorage.removeItem(FOCUSED_TASK_KEY);
  } else {
    await LocalStorage.setItem(FOCUSED_TASK_KEY, taskId);
  }
}

// A different task may have been pinned while the request was in flight.
export async function clearCompletedFocus(taskId: string): Promise<boolean> {
  if ((await getFocusedTaskId()) !== taskId) return false;
  await setFocusedTaskId(null);
  return true;
}

export interface ActiveWorkspaceState {
  /** Selected ID (may be ALL_WORKSPACES_ID if `allowAll` is true) */
  selectedId: string;
  /** True when viewing All Workspaces (Today / Upcoming / Search) */
  isAllWorkspaces: boolean;
  /** The resolved single workspace (always a real Workspace when workspaces exist; used for writes and strictly workspace-scoped views) */
  activeWorkspace: Workspace | undefined;
  /** The user's default workspace */
  defaultWorkspace: Workspace | undefined;
  /** Switch the globally persisted active workspace */
  setActiveWorkspace: (workspaceId: string) => Promise<void>;
  isLoaded: boolean;
}

async function loadStoredWorkspaceId(): Promise<string | undefined> {
  const val = await LocalStorage.getItem<string>(ACTIVE_WORKSPACE_KEY);
  if (val) writeCachedActiveWorkspaceId(val);
  return val;
}

interface WorkspaceOptions {
  allowAll?: boolean;
  overrideWorkspaceId?: string;
}

export function useWorkspaceSelection(options?: WorkspaceOptions) {
  // Hydrate synchronously on frame 0 from Raycast Cache to prevent flicker
  const cachedId = useMemo(() => readCachedActiveWorkspaceId(), []);
  const {
    data: loadedId,
    isLoading,
    mutate,
  } = usePromise(loadStoredWorkspaceId, []);
  const storedId = loadedId ?? cachedId;
  const isLoaded = Boolean(cachedId) || !isLoading;

  const candidate = options?.overrideWorkspaceId ?? storedId;
  const id =
    candidate === ALL_WORKSPACES_ID && !options?.allowAll
      ? undefined
      : candidate;
  const preferred = getExtensionPreferences().defaultWorkspace;
  const selection = useMemo(() => ({ id, preferred }), [id, preferred]);

  const setActiveWorkspace = useCallback(
    async (workspaceId: string) => {
      writeCachedActiveWorkspaceId(workspaceId);
      await mutate(LocalStorage.setItem(ACTIVE_WORKSPACE_KEY, workspaceId), {
        optimisticUpdate: () => workspaceId,
        shouldRevalidateAfter: false,
      });
    },
    [mutate],
  );

  return {
    selection,
    isLoaded,
    resolve(workspaces: Workspace[]): ActiveWorkspaceState {
      return {
        ...resolveWorkspaceSelection(workspaces, selection),
        setActiveWorkspace,
        isLoaded,
      };
    },
  };
}

export function useActiveWorkspace(
  workspaces: Workspace[],
  options?: WorkspaceOptions,
) {
  return useWorkspaceSelection(options).resolve(workspaces);
}
