import { doingTasks, editTaskLine, lineEdits, MarkdownTask } from "./tasks.service";
import { TaskRoot } from "./taskRoot";
import { loadTasks, TaskSettings } from "./taskSettings";

/**
 * Makes `task` the one doing task: tags it #doing, then clears the tag from every other open task.
 * The task is written first, so a stale task fails before anything else changes.
 * Returns the tasks that stopped being doing, for updating a list before it reloads.
 */
export async function startDoing(root: TaskRoot, settings: TaskSettings, task: MarkdownTask): Promise<MarkdownTask[]> {
  await editTaskLine(root.path, task, (l) => lineEdits.setDoing(l, true));
  const others = doingTasks(await loadTasks(root, settings)).filter(
    (t) => !(t.relativePath === task.relativePath && t.line === task.line)
  );
  for (const t of others) await editTaskLine(root.path, t, (l) => lineEdits.setDoing(l, false));
  return others;
}
