import type { Outcome, Project } from "./api";

type ProjectChoice = Readonly<{ choices: readonly Project[]; projectId: string }>;

const everyProject = "";

function projectChoice(projects: Outcome<readonly Project[]> | undefined, saved: string): ProjectChoice {
  if (projects?.kind !== "ok") {
    return { choices: [], projectId: saved };
  }
  const known = saved === everyProject || projects.value.some((project) => project.id === saved);
  return { choices: projects.value, projectId: known ? saved : everyProject };
}

export { type ProjectChoice, everyProject, projectChoice };
