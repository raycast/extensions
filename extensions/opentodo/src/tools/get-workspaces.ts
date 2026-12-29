import { getExtensionPreferences, getOpenTodoClient } from "../api/instance";
import type { Workspace } from "../api/types";
import { getStoredWorkspaceId } from "../hooks/useWorkspace";
import { safeText } from "../lib/e2ee";
import { ALL_WORKSPACES_ID, resolveCommandWorkspace } from "../lib/workspaces";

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
  const active = workspaces.length
    ? resolveCommandWorkspace(workspaces, {
        id: storedId,
        preferred: getExtensionPreferences().defaultWorkspace,
      })
    : undefined;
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
