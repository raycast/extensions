import type { Environment, Project } from "./relic";

export interface Selection {
  project: Project;
  environment: Environment;
}

/** Environment IDs are unique, so one ID selects both the project and the environment. */
export function findSelection(projects: Project[], environmentId: string): Selection | null {
  for (const project of projects) {
    const environment = project.environments.find((candidate) => candidate.id === environmentId);
    if (environment) return { project, environment };
  }
  return null;
}

export function secretReference(environment: string, folder: string | null, key: string): string {
  return `\${{ ${environment}.${folder ? `${folder}/` : ""}${key} }}`;
}

export function groupByFolder<T extends { folder: string | null }>(secrets: T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const secret of secrets) {
    const folder = secret.folder ?? "";
    groups.set(folder, [...(groups.get(folder) ?? []), secret]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}
