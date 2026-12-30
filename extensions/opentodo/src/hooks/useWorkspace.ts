import { usePromise } from "@raycast/utils";
import { useCallback, useMemo } from "react";
import { getExtensionPreferences } from "../api/instance";
import type { Workspace } from "../api/types";
import { scopePrefix } from "../lib/cache";
import {
  ALL_WORKSPACES_ID,
  resolveWorkspaceSelection,
} from "../lib/workspaces";
import { connectionSetting } from "./connectionSetting";

const workspaceSetting = (scope?: string) =>
  connectionSetting("active-workspace-id", scope);
const focusSetting = (scope?: string) =>
  connectionSetting("focused-task-id", scope);

export async function getStoredWorkspaceId(): Promise<string | undefined> {
  const setting = workspaceSetting();
  return setting.read() ?? setting.load();
}

export function setStoredWorkspaceId(workspaceId: string, scope?: string) {
  return workspaceSetting(scope).save(workspaceId);
}

export async function getFocusedTaskId(scope?: string) {
  const setting = focusSetting(scope);
  return setting.read() ?? setting.load();
}

export function setFocusedTaskId(taskId: string | null, scope?: string) {
  return focusSetting(scope).save(taskId ?? undefined);
}

export function useFocusedTaskId() {
  const scope = scopePrefix();
  const cachedId = useMemo(() => focusSetting(scope).read(), [scope]);
  const { data, mutate } = usePromise(
    async (key: string) => ({ scope: key, id: await getFocusedTaskId(key) }),
    [scope],
  );
  const focusedTaskId = data?.scope === scope ? data.id : cachedId;
  function onFocusChanged(taskId: string | null) {
    void mutate(Promise.resolve(taskId), {
      optimisticUpdate: () => ({ scope, id: taskId ?? undefined }),
      shouldRevalidateAfter: false,
    });
  }
  return { focusedTaskId, onFocusChanged };
}

// A different task may have been pinned while the request was in flight.
export async function clearCompletedFocus(
  taskId: string,
  scope = scopePrefix(),
): Promise<boolean> {
  if ((await getFocusedTaskId(scope)) !== taskId) return false;
  await setFocusedTaskId(null, scope);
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
  /** Switch the active workspace for this connection */
  setActiveWorkspace: (workspaceId: string) => Promise<void>;
  ambiguousPreference: boolean;
  isLoaded: boolean;
}

interface WorkspaceOptions {
  allowAll?: boolean;
  overrideWorkspaceId?: string;
}

export function useWorkspaceSelection(options?: WorkspaceOptions) {
  // Hydrate synchronously on frame 0 from Raycast Cache to prevent flicker
  const scope = scopePrefix();
  const cachedId = useMemo(() => workspaceSetting(scope).read(), [scope]);
  const { data, isLoading, mutate } = usePromise(
    async (key: string) => ({
      scope: key,
      id: await workspaceSetting(key).load(),
    }),
    [scope],
  );
  const storedId = data?.scope === scope ? data.id : cachedId;
  const isLoaded =
    Boolean(cachedId) || (!isLoading && (!data || data.scope === scope));

  const candidate = options?.overrideWorkspaceId ?? storedId;
  const id =
    candidate === ALL_WORKSPACES_ID && !options?.allowAll
      ? undefined
      : candidate;
  const preferred = getExtensionPreferences().defaultWorkspace;
  const selection = useMemo(() => ({ id, preferred }), [id, preferred]);

  const setActiveWorkspace = useCallback(
    async (workspaceId: string) => {
      await mutate(setStoredWorkspaceId(workspaceId, scope), {
        optimisticUpdate: () => ({ scope, id: workspaceId }),
        rollbackOnError: true,
        shouldRevalidateAfter: false,
      });
    },
    [mutate, scope],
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
