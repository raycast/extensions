import { z } from "zod";
import { ApiError, Azure, mapBounded } from "./http.ts";
import { normalizeId } from "./identity.ts";

export const repository = z.object({
  id: z.string(),
  name: z.string(),
  project: z.object({ id: z.guid(), name: z.string().optional() }).nullish().catch(undefined),
});

export async function repositoryInventory(api: Azure) {
  const projects = await mapBounded([api.config.project, ...api.config.prOnlyProjects], async (project) => {
    try {
      const entries = await api.list("git", "git/repositories", repository, { project, paging: "token" });
      return {
        repositories: entries.map((entry) => ({
          id: normalizeId(entry.id),
          name: entry.name,
          project: entry.project?.name ?? project,
        })),
        notes: [],
      };
    } catch (error) {
      if (!(error instanceof ApiError) || ![403, 404].includes(error.status)) throw error;
      return {
        repositories: [],
        notes: [`Repositories in "${project}" are unavailable (HTTP ${error.status}). Check its name and access.`],
      };
    }
  });
  return {
    repositories: [
      ...new Map(projects.flatMap((project) => project.repositories).map((repo) => [repo.id, repo])).values(),
    ].sort((a, b) => a.name.localeCompare(b.name) || a.project.localeCompare(b.project) || a.id.localeCompare(b.id)),
    notes: projects.flatMap((project) => project.notes),
  };
}
