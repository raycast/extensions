import { getAiSearchVisibility } from "../lib/api";
import { resolveProjectId } from "../lib/tool-project";

type Input = {
  /**
   * The brand name, keyword or domain to look up, for example "Notion" or "notion.so"
   */
  query: string;
  /**
   * Up to 5 competitor brands or domains to compare share of voice against
   */
  competitors?: string[];
  /**
   * The Conqueror project id from list-projects. Leave empty to use the user's first project.
   */
  projectId?: string;
};

/**
 * Get how often a brand is mentioned in ChatGPT and Google AI Overviews (US, English), with AI search
 * volume per platform and, when competitors are given, share of voice. This spends Conqueror credits.
 */
export default async function tool(input: Input) {
  const projectId = await resolveProjectId(input.projectId);
  return getAiSearchVisibility(projectId, input.query.trim(), input.competitors?.slice(0, 5));
}
