import { useCachedPromise } from "@raycast/utils";
import { getOpenTodoClient } from "../api/instance";
import { scopePrefix } from "../lib/cache";
import {
  resolveWorkspaceSelection,
  WorkspacePartitioner,
  type WorkspaceSelection,
} from "../lib/workspaces";
import { widgetScope } from "../lib/widgets";
import { getFocusedTaskId, useWorkspaceSelection } from "./useWorkspace";

type WidgetFilters = { workspace?: string; project?: string };

async function fetchWidgetData(
  connection: string,
  selection: WorkspaceSelection,
  filters: WidgetFilters,
  focus: boolean,
) {
  // Raycast ends a refresh after 30 seconds. Reserve time to render errors.
  const deadline = AbortSignal.timeout(24_000);
  const client = getOpenTodoClient(connection);
  const [workspaces, projects, me, pinnedId] = await Promise.all([
    client.listWorkspaces(deadline),
    client.listProjects(undefined, deadline),
    focus ? client.getMe(deadline) : undefined,
    focus ? getFocusedTaskId(connection) : undefined,
  ]);
  const scope = widgetScope(
    new WorkspacePartitioner(workspaces, projects, []),
    projects,
    resolveWorkspaceSelection(workspaces, selection).selectedId,
    filters,
  );
  const tasks = scope.workspaceId
    ? await client.listTasks(
        {
          workspace_id: scope.workspaceId,
          project_id: scope.projectId,
        },
        deadline,
      )
    : [];
  return {
    workspaces,
    projects,
    tasks,
    focusList: me?.closed_list,
    pinnedId,
    scope,
  };
}

export function useWidgetData(
  { workspace, project }: WidgetFilters,
  focus = false,
) {
  const active = useWorkspaceSelection({ allowAll: true });
  const result = useCachedPromise(
    fetchWidgetData,
    [scopePrefix(), active.selection, { workspace, project }, focus],
    { execute: active.isLoaded, onError: () => {} },
  );
  const data = result.data;
  const partitioner =
    data &&
    new WorkspacePartitioner(data.workspaces, data.projects, data.tasks);
  return {
    ...result,
    isLoading: result.isLoading || !active.isLoaded,
    partitioner,
    scope: data?.scope,
  };
}
