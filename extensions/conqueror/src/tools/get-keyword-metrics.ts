import { getKeywordMetrics } from "../lib/api";
import { resolveProjectId } from "../lib/tool-project";

type Input = {
  /**
   * The exact keywords to look up, up to 100
   */
  keywords: string[];
  /**
   * The Conqueror project id from list-projects. Leave empty to use the user's first project.
   */
  projectId?: string;
};

/**
 * Get monthly search volume, keyword difficulty, CPC, competition and intent for specific keywords
 * in the project's market. This spends Conqueror credits.
 */
export default async function tool(input: Input) {
  const projectId = await resolveProjectId(input.projectId);
  const { keywords } = await getKeywordMetrics(projectId, input.keywords.slice(0, 100));
  return keywords.map((row) => ({
    keyword: row.keyword,
    searchVolume: row.search_volume,
    keywordDifficulty: row.keyword_difficulty,
    cpc: row.cpc,
    competition: row.competition,
    intent: row.main_intent,
  }));
}
