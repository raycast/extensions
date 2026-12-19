import { useCachedPromise } from "@raycast/utils";
import { getOpenTodoClient } from "../api/instance";
import { scopePrefix } from "../lib/cache";
import { WorkspacePartitioner } from "../lib/workspaces";
import { widgetScope } from "../lib/widgets";
import { getFocusedTaskId, useActiveWorkspace } from "./useWorkspace";

export function useWidgetData(
  preferences: { workspace?: string; project?: string },
  focus = false,
) {
  const result = useCachedPromise(
    async ({ loadFocus, scope }: { loadFocus: boolean; scope: string }) => {
      const client = getOpenTodoClient(scope);
      const [workspaces, projects, tasks, sections, me, pinnedId] =
        await Promise.all([
          client.listWorkspaces(),
          client.listProjects(),
          client.listTasks(),
          loadFocus ? client.listSections() : [],
          loadFocus ? client.getMe() : undefined,
          loadFocus ? getFocusedTaskId() : undefined,
        ]);
      return {
        workspaces,
        projects,
        tasks,
        sections,
        focusList: me?.closed_list,
        pinnedId,
      };
    },
    [{ loadFocus: focus, scope: scopePrefix() }],
    { onError: () => {} },
  );
  const data = result.data;
  const active = useActiveWorkspace(data?.workspaces ?? [], { allowAll: true });
  const partitioner =
    data &&
    new WorkspacePartitioner(data.workspaces, data.projects, data.tasks);
  const scope =
    data &&
    partitioner &&
    widgetScope(partitioner, data.projects, active.selectedId, preferences);
  return {
    ...result,
    isLoading: result.isLoading || !active.isLoaded,
    partitioner,
    scope,
  };
}
