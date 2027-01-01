import { getSerpResults } from "../lib/api";
import { resolveProjectId } from "../lib/tool-project";

type Input = {
  /**
   * 1 to 10 search queries to fetch the Google results for
   */
  keywords: string[];
  /**
   * The Conqueror project id from list-projects. Leave empty to use the user's first project.
   */
  projectId?: string;
};

/**
 * Get the current Google top results (position, title, URL, domain) for each query in the
 * project's market. This spends Conqueror credits.
 */
export default async function tool(input: Input) {
  const projectId = await resolveProjectId(input.projectId);
  return getSerpResults(projectId, input.keywords.slice(0, 10));
}
