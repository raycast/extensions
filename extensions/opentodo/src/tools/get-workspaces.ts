import { getExtensionPreferences, getOpenTodoClient } from "../api/instance";
import type { Workspace } from "../api/types";
import { getStoredWorkspaceId } from "../hooks/useWorkspace";
import {
  ALL_WORKSPACES_ID,
  findWorkspaceByNameOrId,
  resolveDefaultWorkspace,
} from "../lib/workspaces";

export async function resolveToolWorkspace(
  workspaces: Workspace[],
  requestedWorkspace?: string,
): Promise<Workspace | undefined> {
  if (requestedWorkspace?.trim()) {
    const matched = findWorkspaceByNameOrId(workspaces, requestedWorkspace);
    if (!matched) {
      const available = workspaces.map((w) => w.name).join(", ");
      throw new Error(
        `Workspace "${requestedWorkspace.trim()}" not found.${available ? ` Available workspaces: ${available}.` : ""}`,
      );
    }
    return matched;
  }
  const storedId = await getStoredWorkspaceId();
  if (storedId && storedId !== ALL_WORKSPACES_ID) {
    const stored = workspaces.find((w) => w.id === storedId);
    if (stored) return stored;
  }
  const pref = findWorkspaceByNameOrId(
    workspaces,
    getExtensionPreferences().defaultWorkspace,
  );
  return pref ?? resolveDefaultWorkspace(workspaces);
}

export default async function getWorkspacesTool() {
  const client = getOpenTodoClient();
  const [workspaces, storedId] = await Promise.all([
    client.listWorkspaces(),
    getStoredWorkspaceId(),
  ]);
  const active = await resolveToolWorkspace(workspaces);
  return {
    activeWorkspaceId: active?.id ?? null,
    activeWorkspaceName: active?.name ?? null,
    isAllWorkspacesSelected: storedId === ALL_WORKSPACES_ID,
    workspaces: workspaces.map((w) => ({
      id: w.id,
      name: w.name,
      default: Boolean(w.default),
      role: w.role ?? "owner",
      features: w.features ?? {},
    })),
  };
}
