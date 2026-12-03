import { OmniFocusTask } from "../types/task";
import { executeScript } from "../utils/executeScript";

/**
 * Lists every remaining task (not completed or dropped) in the inbox and all projects, including deferred and
 * blocked ones. Unlike listing a perspective, this doesn't change what the OmniFocus window shows.
 */
export async function listAllTasks(): Promise<OmniFocusTask[]> {
  const result = await executeScript<string>(`
const omnifocus = Application("OmniFocus");

// Read the tasks inside OmniFocus (Omni Automation) in a single call. Same fields as list-perspectives-tasks.ts.
function readAllTasks() {
  const iso = (date) => (date ? date.toISOString() : null);
  // The project's name with its folders, e.g. "Work › Single Action", so same-named projects stay apart.
  const projectLabels = new Map();
  const projectLabel = (project) => {
    const key = project.id.primaryKey;
    if (!projectLabels.has(key)) {
      const names = [project.name];
      for (let folder = project.parentFolder; folder; folder = folder.parent) {
        names.unshift(folder.name);
      }
      projectLabels.set(key, names.join(" › "));
    }
    return projectLabels.get(key);
  };
  const remaining = flattenedTasks.filter(
    (task) => task.taskStatus !== Task.Status.Completed && task.taskStatus !== Task.Status.Dropped,
  );
  return JSON.stringify(
    remaining.map((task) => {
      // Planned dates require OmniFocus 4.7+ and a migrated database; fall back to null otherwise.
      let plannedDate = null;
      try {
        plannedDate = iso(task.plannedDate);
      } catch (e) {
        plannedDate = null;
      }
      const project = task.containingProject;
      return {
        id: task.id.primaryKey,
        name: task.name,
        flagged: task.flagged,
        deferDate: iso(task.deferDate),
        plannedDate,
        dueDate: iso(task.dueDate),
        dropped: false,
        completed: false,
        tags: task.tags.map((tag) => tag.name),
        note: task.noteText.string,
        projectName: project ? projectLabel(project) : null,
      };
    }),
  );
}

return omnifocus.evaluateJavascript("(" + readAllTasks.toString() + ")()");
`);

  return JSON.parse(result) as OmniFocusTask[];
}
