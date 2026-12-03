import { SOURCE_ORDER, type SourceId } from "../sources";
import type { Project } from "./project";

export interface SourceResult {
  source: SourceId;
  projects: Project[];
}

/**
 * Merges the results of every enabled source into a single list.
 *
 * Projects are identified by their normalized path. When several sources know
 * about the same project, their metadata is combined: every source is kept for
 * the badge, the best (lowest) rank wins, and the most recent opening time is
 * preserved.
 */
export function mergeProjects(results: SourceResult[]): Project[] {
  const merged = new Map<string, Project>();

  for (const result of results) {
    for (const project of result.projects) {
      const existing = merged.get(project.id);
      if (!existing) {
        merged.set(project.id, { ...project, sources: [...project.sources] });
        continue;
      }

      existing.sources = [...new Set([...existing.sources, ...project.sources])].sort(
        (a, b) => SOURCE_ORDER.indexOf(a) - SOURCE_ORDER.indexOf(b),
      );

      if (project.rank !== undefined && (existing.rank === undefined || project.rank < existing.rank)) {
        existing.rank = project.rank;
      }

      if (project.lastOpenedAt && (!existing.lastOpenedAt || project.lastOpenedAt > existing.lastOpenedAt)) {
        existing.lastOpenedAt = project.lastOpenedAt;
      }

      if (!existing.technology && project.technology) {
        existing.technology = project.technology;
      }
    }
  }

  return [...merged.values()];
}
