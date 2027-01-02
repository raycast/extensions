import { getBacklinksOverview } from "../lib/api";
import { resolveProjectId } from "../lib/tool-project";

type Input = {
  /**
   * The domain or URL to analyze, for example "example.com"
   */
  target: string;
  /**
   * The Conqueror project id from list-projects. Leave empty to use the user's first project.
   */
  projectId?: string;
};

/**
 * Get a backlink profile: total backlinks, referring domains, referring pages, domain rank and the
 * top referring domains. This spends Conqueror credits.
 */
export default async function tool(input: Input) {
  const projectId = await resolveProjectId(input.projectId);
  const result = await getBacklinksOverview(projectId, input.target.trim());
  return { ...result, referringDomains: result.referringDomains.slice(0, 25) };
}
