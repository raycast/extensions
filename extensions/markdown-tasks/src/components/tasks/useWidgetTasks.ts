import { usePromise } from "@raycast/utils";
import { useCallback, useMemo } from "react";
import { TaskRoot } from "../../api/taskRoot";
import { MarkdownTask } from "../../api/tasks.service";
import { getTaskSettings, getTaskRoot, loadTasks, TaskSettings } from "../../api/taskSettings";

export interface WidgetTasks {
  settings: TaskSettings;
  root?: TaskRoot;
  tasks: MarkdownTask[];
  error?: string;
  isLoading: boolean;
  reload: () => Promise<void>;
}

/**
 * Loads every task for a widget. Unlike useTaskData it never toasts: widgets may only show
 * feedback from an action, so a load failure is returned as `error` for an empty state.
 */
export function useWidgetTasks(): WidgetTasks {
  const settings = useMemo(() => getTaskSettings(), []);
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const root = await getTaskRoot(settings);
      return { root, tasks: await loadTasks(root, settings) };
    },
    [],
    { onError: () => undefined }
  );

  const reload = useCallback(async () => {
    try {
      await revalidate();
    } catch {
      // Shown through `error`.
    }
  }, [revalidate]);

  return { settings, root: data?.root, tasks: data?.tasks ?? [], error: error?.message, isLoading, reload };
}
