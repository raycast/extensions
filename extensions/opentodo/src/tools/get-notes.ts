import { getOpenTodoClient } from "../api/instance";
import { safeText } from "../lib/e2ee";
import {
  WorkspacePartitioner,
  isWorkspaceFeatureEnabled,
} from "../lib/workspaces";
import { resolveToolWorkspace } from "./get-workspaces";

type Input = {
  /** Optional workspace name or ID. Defaults to active workspace. */
  workspace?: string;
  /** Optional search string to filter note titles and content */
  search?: string;
  /** Set true to return only daily notes */
  dailyOnly?: boolean;
};

export default async function getNotesTool(input: Input = {}) {
  const client = getOpenTodoClient();
  const [workspaces, projects, notes] = await Promise.all([
    client.listWorkspaces(),
    client.listProjects(),
    client.listNotes(),
  ]);
  const targetWs = await resolveToolWorkspace(workspaces, input.workspace);
  if (targetWs && !isWorkspaceFeatureEnabled(targetWs, "notes")) {
    return { workspace: targetWs.name, disabled: true, notes: [] };
  }
  const partitioner = new WorkspacePartitioner(workspaces, projects, []);
  const wsId = targetWs?.id ?? partitioner.defaultWorkspaceId;
  const needle = input.search?.trim().toLowerCase();

  const filtered = partitioner
    .filterNotes(notes, wsId)
    .filter((n) => {
      if (n.deleted_at) return false;
      if (input.dailyOnly && !n.day) return false;
      if (needle) {
        return (
          safeText(n.title).toLowerCase().includes(needle) ||
          safeText(n.description).toLowerCase().includes(needle)
        );
      }
      return true;
    })
    .slice(0, 40);

  return {
    workspace: targetWs?.name ?? "Default",
    notes: filtered.map((n) => ({
      id: n.id,
      title: safeText(n.title),
      day: n.day ?? null,
      template: Boolean(n.template),
      excerpt: safeText(n.description).slice(0, 500),
    })),
  };
}
