import { OmniFocusTask } from "../types/task";
import { executeScript } from "../utils/executeScript";
import { showFailureToast } from "@raycast/utils";

export async function listPerspectiveTasks(perspectiveName?: string): Promise<OmniFocusTask[]> {
  if (!perspectiveName) {
    return [];
  }
  const result = await executeScript<string>(
    `
const omnifocus = Application("OmniFocus");
const document = omnifocus.defaultDocument();
const window = document.documentWindows[0];

window.perspectiveName = args.perspectiveName;

// All row ids in one Apple Event. Rows such as Forecast's day and calendar rows have no id; skip them.
const ids = window.content.leaves.id().filter(Boolean);

// Read the task details inside OmniFocus (Omni Automation) in a single call. Reading them through
// AppleScript costs one Apple Event per property, about 90 ms per task, so large perspectives
// (a few hundred tasks) exceeded the script timeout.
function readTasks(ids) {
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
  const tasks = [];
  for (const id of ids) {
    const task = Task.byIdentifier(id);
    // Rows that aren't tasks aren't listed.
    if (!task) {
      continue;
    }

    // Planned dates require OmniFocus 4.7+ and a migrated database; fall back to null otherwise.
    let plannedDate = null;
    try {
      plannedDate = iso(task.plannedDate);
    } catch (e) {
      plannedDate = null;
    }

    const project = task.containingProject;
    tasks.push({
      id: task.id.primaryKey,
      name: task.name,
      flagged: task.flagged,
      deferDate: iso(task.deferDate),
      plannedDate,
      dueDate: iso(task.dueDate),
      // Matches AppleScript's "dropped": the task itself was dropped, not just its project.
      dropped: Boolean(task.dropDate),
      completed: task.completed,
      tags: task.tags.map((tag) => tag.name),
      // Plain text, like AppleScript's "note". The "note" property can include link markup.
      note: task.noteText.string,
      projectName: project ? projectLabel(project) : null,
    });
  }
  return JSON.stringify(tasks);
}

return omnifocus.evaluateJavascript("(" + readTasks.toString() + ")(" + JSON.stringify(ids) + ")");
`,
    { perspectiveName },
  );

  // Parse the JSON string back into an array of tasks
  try {
    return JSON.parse(result) as OmniFocusTask[];
  } catch (e) {
    await showFailureToast("Failed to load tasks from perspective");
    throw new Error(`Failed to parse tasks result: ${e}`);
  }
}
