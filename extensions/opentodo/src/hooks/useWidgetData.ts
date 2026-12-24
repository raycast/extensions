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
  const client = getOpenTodoClient(connection);
  const [workspaces, projects, me, pinnedId] = await Promise.all([
    client.listWorkspaces(),
    client.listProjects(),
    focus ? client.getMe() : undefined,
    focus ? getFocusedTaskId() : undefined,
  ]);
  const scope = widgetScope(
    new WorkspacePartitioner(workspaces, projects, []),
    projects,
    resolveWorkspaceSelection(workspaces, selection).selectedId,
    filters,
  );
  const tasks = scope.workspaceId
    ? await client.listTasks({
        workspace_id: scope.workspaceId,
        project_id: scope.projectId,
      })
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
