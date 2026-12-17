import { getRankedKeywords } from "../lib/api";
import { resolveProjectId } from "../lib/tool-project";

type Input = {
  /**
   * The domain or page URL to get ranking keywords for, for example "example.com"
   */
  target: string;
  /**
   * How many keywords to return, from 1 to 100. Defaults to 50.
   */
  limit?: number;
  /**
   * The Conqueror project id from list-projects. Leave empty to use the user's first project.
   */
  projectId?: string;
};

/**
 * Get the keywords a domain or page ranks for in Google, with position, search volume, CPC and
 * ranking URL. This spends Conqueror credits.
 */
export default async function tool(input: Input) {
  const projectId = await resolveProjectId(input.projectId);
  const limit = Math.min(Math.max(Math.round(input.limit ?? 50), 1), 100);
  return getRankedKeywords(projectId, input.target.trim(), limit);
}
