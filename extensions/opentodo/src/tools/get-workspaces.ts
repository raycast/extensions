import { getExtensionPreferences, getOpenTodoClient } from "../api/instance";
import type { Workspace } from "../api/types";
import { getStoredWorkspaceId } from "../hooks/useWorkspace";
import { safeText } from "../lib/e2ee";
import {
  ALL_WORKSPACES_ID,
  resolveCommandWorkspace,
  resolveWorkspaceSelection,
} from "../lib/workspaces";

export async function resolveToolWorkspace(
  workspaces: Workspace[],
  requestedWorkspace?: string,
): Promise<Workspace> {
  return resolveCommandWorkspace(
    workspaces,
    {
      id: requestedWorkspace?.trim() ? undefined : await getStoredWorkspaceId(),
      preferred: getExtensionPreferences().defaultWorkspace,
    },
    requestedWorkspace,
  );
}

export default async function getWorkspacesTool() {
  const client = getOpenTodoClient();
  const [workspaces, storedId] = await Promise.all([
    client.listWorkspaces(),
    getStoredWorkspaceId(),
  ]);
  const { activeWorkspace: active } = resolveWorkspaceSelection(workspaces, {
    id: storedId === ALL_WORKSPACES_ID ? undefined : storedId,
    preferred: getExtensionPreferences().defaultWorkspace,
  });
  return {
    activeWorkspaceId: active?.id ?? null,
    activeWorkspaceName: active ? safeText(active.name) : null,
    isAllWorkspacesSelected: storedId === ALL_WORKSPACES_ID,
    workspaces: workspaces.map((w) => ({
      id: w.id,
      name: safeText(w.name),
      default: Boolean(w.default),
      role: w.role ?? "owner",
      features: w.features ?? {},
    })),
  };
}
