import { showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TaskRoot } from "../../api/taskRoot";
import { Project } from "../../api/captureTask.service";
import { MarkdownTask } from "../../api/tasks.service";
import { getTaskSettings, getTaskRoot, loadProjects, loadTasks, TaskSettings } from "../../api/taskSettings";

export interface TaskData {
  settings: TaskSettings;
  root?: TaskRoot;
  tasks: MarkdownTask[];
  projects: Project[];
  loading: boolean;
  reload: () => Promise<void>;
  /** Updates the list right away, before a write finishes; the reload after the write corrects it. */
  patch: (update: (tasks: MarkdownTask[]) => MarkdownTask[]) => void;
}

/** Loads the tasks folder, its projects and every task. Shared by View Tasks and the menu bar. */
export function useTaskData(initialTasks: MarkdownTask[] = [], onLoaded?: (tasks: MarkdownTask[]) => void): TaskData {
  const settings = useMemo(() => getTaskSettings(), []);
  const rootRef = useRef<TaskRoot | undefined>(undefined);
  const [root, setRoot] = useState<TaskRoot>();
  const [tasks, setTasks] = useState<MarkdownTask[]>(initialTasks);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const v = rootRef.current ?? (await getTaskRoot(settings));
      rootRef.current = v;
      setRoot(v);
      const [freshTasks, freshProjects] = await Promise.all([loadTasks(v, settings), loadProjects(v, settings)]);
      setTasks(freshTasks);
      setProjects(freshProjects);
      onLoaded?.(freshTasks);
    } catch (error) {
      if (error instanceof Error && /worker unloaded/i.test(error.message)) return;
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't load tasks",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setLoading(false);
    }
  }, [settings]);

  useEffect(() => {
    reload();
  }, [reload]);

  const patch = useCallback((update: (tasks: MarkdownTask[]) => MarkdownTask[]) => setTasks(update), []);

  return { settings, root, tasks, projects, loading, reload, patch };
}
