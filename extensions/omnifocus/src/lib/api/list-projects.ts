import { getProjectLabel, Project } from "../types/project";
import { executeScript } from "../utils/executeScript";

/** Lists the active projects with their folder path, sorted by folder and name. */
export async function getProjects(): Promise<Project[]> {
  const result = await executeScript<string>(`
const omnifocus = Application("OmniFocus");

// Read the projects inside OmniFocus (Omni Automation) in a single call, including their folder path.
function readProjects() {
  return JSON.stringify(
    flattenedProjects
      .filter((project) => project.status === Project.Status.Active)
      .map((project) => {
        const folders = [];
        for (let folder = project.parentFolder; folder; folder = folder.parent) {
          folders.unshift(folder.name);
        }
        return {
          // The id of the project's task is the one AppleScript uses for the project (see assign-project-to-task.ts).
          id: project.task.id.primaryKey,
          name: project.name,
          folder: folders.join(" › "),
        };
      }),
  );
}

return omnifocus.evaluateJavascript("(" + readProjects.toString() + ")()");
`);

  const projects = JSON.parse(result) as Project[];
  return projects.sort((p1, p2) => getProjectLabel(p1).localeCompare(getProjectLabel(p2)));
}
