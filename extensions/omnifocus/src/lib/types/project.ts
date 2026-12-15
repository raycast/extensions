export type Project = {
  id: string;
  name: string;
  /** Names of the folders containing the project, outermost first, e.g. "Work › Clients". Empty at the top level. */
  folder: string;
};

/** The project's name with its folder, e.g. "Work › Single Action", to tell same-named projects apart. */
export function getProjectLabel(project: Project) {
  return project.folder ? `${project.folder} › ${project.name}` : project.name;
}
