import { useCallback, useEffect, useMemo, useState } from "react";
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
  const [root, setRoot] = useState<TaskRoot>();
  const [tasks, setTasks] = useState<MarkdownTask[]>([]);
  const [error, setError] = useState<string>();
  const [isLoading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const v = await getTaskRoot(settings);
      setTasks(await loadTasks(v, settings));
      setRoot(v);
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [settings]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { settings, root, tasks, error, isLoading, reload };
}
