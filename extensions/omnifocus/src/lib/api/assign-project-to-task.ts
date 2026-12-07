import { executeScript } from "../utils/executeScript";

/** Moves the task into the project right away, instead of leaving it in the inbox until the next Clean Up. */
export async function assignProjectToTask(taskId: string, projectId: string) {
  const result = await executeScript<string>(
    `
const omnifocus = Application("OmniFocus");

// Runs inside OmniFocus (Omni Automation), where tasks can be moved directly.
function moveToProject(taskId, projectId) {
  const task = Task.byIdentifier(taskId);
  if (!task) {
    return "task_not_found";
  }
  // Match by id: project names are not unique across folders. A project's id is the id of its task.
  const project = flattenedProjects.find((p) => p.task.id.primaryKey === projectId);
  if (!project) {
    return "project_not_found";
  }
  moveTasks([task], project);
  return "moved";
}

return omnifocus.evaluateJavascript(
  "(" + moveToProject.toString() + ")(" + JSON.stringify(args.taskId) + ", " + JSON.stringify(args.projectId) + ")",
);
`,
    { taskId, projectId },
  );

  if (result !== "moved") {
    throw new Error(result);
  }
}
