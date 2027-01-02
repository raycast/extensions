import { getDomainOverview } from "../lib/api";
import { cleanDomain } from "../lib/format";
import { resolveProjectId } from "../lib/tool-project";

type Input = {
  /**
   * The domain to analyze, for example "example.com"
   */
  domain: string;
  /**
   * The Conqueror project id from list-projects. Leave empty to use the user's first project.
   */
  projectId?: string;
};

/**
 * Get a domain's estimated monthly organic traffic, number of ranking keywords, backlinks and
 * referring domains. This spends Conqueror credits.
 */
export default async function tool(input: Input) {
  const projectId = await resolveProjectId(input.projectId);
  return getDomainOverview(projectId, cleanDomain(input.domain));
}
