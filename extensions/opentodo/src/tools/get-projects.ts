import { getOpenTodoClient } from "../api/instance";
import { safeText } from "../lib/e2ee";
import { WorkspacePartitioner } from "../lib/workspaces";
import { resolveToolWorkspace } from "./get-workspaces";

type Input = {
  /** Optional workspace name or ID. Defaults to active workspace. */
  workspace?: string;
  /** Set true to include archived projects in the result */
  includeArchived?: boolean;
};

export default async function getProjectsTool(input: Input = {}) {
  const client = getOpenTodoClient();
  const [workspaces, projects] = await Promise.all([
    client.listWorkspaces(),
    client.listProjects(),
  ]);
  const targetWs = await resolveToolWorkspace(workspaces, input.workspace);
  const partitioner = new WorkspacePartitioner(workspaces, projects, []);
  const wsId = targetWs?.id ?? partitioner.defaultWorkspaceId;

  const list = partitioner
    .filterProjects(projects, wsId)
    .filter((p) => !p.deleted_at && (input.includeArchived || !p.archived));

  return {
    workspace: targetWs?.name ?? "Default",
    projects: list.map((p) => ({
      id: p.id,
      name: safeText(p.name),
      parentId: p.parent_id ?? null,
      flowMode: p.flow_mode || "parallel",
      reusable: Boolean(p.reusable),
      archived: Boolean(p.archived),
      billable: Boolean(p.billable),
    })),
  };
}
