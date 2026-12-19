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
  findWorkspaceByNameOrId,
  resolveDefaultWorkspace,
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

export function useActiveWorkspace(
  workspaces: Workspace[],
  options?: { allowAll?: boolean; overrideWorkspaceId?: string },
): ActiveWorkspaceState {
  const allowAll = options?.allowAll ?? false;
  // Hydrate synchronously on frame 0 from Raycast Cache to prevent flicker
  const cachedId = useMemo(() => readCachedActiveWorkspaceId(), []);
  const {
    data: loadedId,
    isLoading,
    mutate,
  } = usePromise(loadStoredWorkspaceId, []);
  const storedId = loadedId ?? cachedId;
  const isLoaded = Boolean(cachedId) || !isLoading;

  const defaultWorkspace = useMemo(
    () => resolveDefaultWorkspace(workspaces),
    [workspaces],
  );

  const resolved = useMemo(() => {
    if (workspaces.length === 0) {
      return {
        selectedId: storedId ?? "",
        isAllWorkspaces: false,
        activeWorkspace: undefined,
      };
    }

    const candidate = options?.overrideWorkspaceId ?? storedId;

    if (candidate === ALL_WORKSPACES_ID) {
      if (allowAll) {
        return {
          selectedId: ALL_WORKSPACES_ID,
          isAllWorkspaces: true,
          activeWorkspace: defaultWorkspace,
        };
      }
      const prefWs = findWorkspaceByNameOrId(
        workspaces,
        getExtensionPreferences().defaultWorkspace,
      );
      const fallbackWs = prefWs ?? defaultWorkspace ?? workspaces[0];
      return {
        selectedId: fallbackWs.id,
        isAllWorkspaces: false,
        activeWorkspace: fallbackWs,
      };
    }

    if (candidate) {
      const exact = workspaces.find((w) => w.id === candidate);
      if (exact) {
        return {
          selectedId: exact.id,
          isAllWorkspaces: false,
          activeWorkspace: exact,
        };
      }
    }

    const prefWs = findWorkspaceByNameOrId(
      workspaces,
      getExtensionPreferences().defaultWorkspace,
    );
    if (prefWs) {
      return {
        selectedId: prefWs.id,
        isAllWorkspaces: false,
        activeWorkspace: prefWs,
      };
    }

    const fallback = defaultWorkspace ?? workspaces[0];
    return {
      selectedId: fallback.id,
      isAllWorkspaces: false,
      activeWorkspace: fallback,
    };
  }, [
    workspaces,
    storedId,
    options?.overrideWorkspaceId,
    allowAll,
    defaultWorkspace,
  ]);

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
    ...resolved,
    defaultWorkspace,
    setActiveWorkspace,
    isLoaded,
  };
}
