import { listProjects } from "./api";

export async function resolveProjectId(projectId: string | undefined): Promise<string> {
  if (projectId && projectId.trim().length > 0) {
    return projectId.trim();
  }
  const projects = await listProjects();
  if (projects.length === 0) {
    throw new Error("This Conqueror account has no projects yet. Create one in Conqueror first.");
  }
  return projects[0].id;
}
