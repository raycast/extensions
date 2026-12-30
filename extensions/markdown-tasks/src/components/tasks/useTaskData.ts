import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useMemo, useRef, useState } from "react";
import { TaskRoot } from "../../api/taskRoot";
import { Project } from "../../api/captureTask.service";
import { Area, withAreaNames } from "../../api/areas";
import { MarkdownTask } from "../../api/tasks.service";
import { getTaskSettings, getTaskRoot, loadPlaces, loadTasks, TaskSettings } from "../../api/taskSettings";

export interface TaskData {
  settings: TaskSettings;
  root?: TaskRoot;
  tasks: MarkdownTask[];
  projects: Project[];
  areas: Area[];
  loading: boolean;
  /** Set when the last load failed; views show it instead of an empty list. */
  error?: Error;
  reload: () => Promise<void>;
  /** Updates the list right away, after a write succeeds and before the reload finishes. */
  patch: (update: (tasks: MarkdownTask[]) => MarkdownTask[]) => void;
}

const isUnload = (error: Error) => /worker unloaded/i.test(error.message);

/** Loads the tasks folder, its projects and every task. Shared by View Tasks and the menu bar. */
export function useTaskData(initialTasks: MarkdownTask[] = [], onLoaded?: (tasks: MarkdownTask[]) => void): TaskData {
  const settings = useMemo(() => getTaskSettings(), []);
  const rootRef = useRef<TaskRoot | undefined>(undefined);
  // An optimistic patch shows until the next load replaces it.
  const [patched, setPatched] = useState<MarkdownTask[]>();

  const { data, isLoading, error, revalidate } = usePromise(
    async () => {
      const root = rootRef.current ?? (await getTaskRoot(settings));
      rootRef.current = root;
      const [tasks, places] = await Promise.all([loadTasks(root, settings), loadPlaces(root, settings)]);
      return { root, tasks: withAreaNames(tasks, places.areas), ...places };
    },
    [],
    {
      onData: (loaded) => {
        setPatched(undefined);
        onLoaded?.(loaded.tasks);
      },
      onError: async (e) => {
        if (!isUnload(e)) await showFailureToast(e, { title: "Couldn't load tasks" });
      },
    }
  );

  const tasks = patched ?? data?.tasks ?? initialTasks;
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  const reload = useCallback(async () => {
    try {
      await revalidate();
    } catch {
      // onError already reported it, and `error` carries it to the view.
    }
  }, [revalidate]);

  const patch = useCallback(
    (update: (tasks: MarkdownTask[]) => MarkdownTask[]) => setPatched(update(tasksRef.current)),
    []
  );

  return {
    settings,
    root: data?.root,
    tasks,
    projects: data?.projects ?? [],
    areas: data?.areas ?? [],
    loading: isLoading,
    error: error && !isUnload(error) ? error : undefined,
    reload,
    patch,
  };
}
