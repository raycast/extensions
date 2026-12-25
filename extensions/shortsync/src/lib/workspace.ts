import { useCachedPromise, useLocalStorage } from "@raycast/utils";

import { isOrganizationKey, listWorkspaces } from "./api";
import type { Workspace } from "./types";

/** LocalStorage key shared by all commands, so they act on the same workspace. */
const WORKSPACE_STORAGE_KEY = "workspace-id";

export interface WorkspaceState {
  /** True for an organization key, which needs a workspace picked. */
  isOrgKey: boolean;
  workspaces: Workspace[];
  /** The workspace to send with requests; undefined for a workspace key. */
  workspaceId: string | undefined;
  workspace: Workspace | undefined;
  setWorkspaceId: (id: string) => Promise<void>;
  /** False until an organization key has a workspace to act on. */
  ready: boolean;
  isLoading: boolean;
  error: Error | undefined;
}

/**
 * The workspace the commands act on. A workspace key is pinned to its own
 * workspace, so nothing is picked. An organization key lists its workspaces
 * and uses the last one picked in any command, else the first.
 */
export function useWorkspace(): WorkspaceState {
  const isOrgKey = isOrganizationKey();
  const { value: storedId, setValue, isLoading: storageLoading } = useLocalStorage<string>(WORKSPACE_STORAGE_KEY);
  const {
    data: workspaces = [],
    isLoading: listLoading,
    error,
  } = useCachedPromise(listWorkspaces, [], { execute: isOrgKey, keepPreviousData: true });

  let workspaceId: string | undefined;
  if (isOrgKey && !storageLoading) {
    workspaceId =
      workspaces.length > 0
        ? (workspaces.find((w) => w.id === storedId)?.id ?? workspaces[0].id)
        : // Use the stored pick right away while the list loads.
          storedId;
  }

  return {
    isOrgKey,
    workspaces,
    workspaceId,
    workspace: workspaces.find((w) => w.id === workspaceId),
    setWorkspaceId: setValue,
    ready: !isOrgKey || !!workspaceId,
    isLoading: isOrgKey && (storageLoading || listLoading),
    error,
  };
}
