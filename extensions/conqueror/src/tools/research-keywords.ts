import { researchKeywords } from "../lib/api";
import { resolveProjectId } from "../lib/tool-project";

type Input = {
  /**
   * 1 to 5 seed keywords to research, for example ["running shoes", "trail shoes"]
   */
  seeds: string[];
  /**
   * The Conqueror project id from list-projects. Leave empty to use the user's first project.
   */
  projectId?: string;
};

/**
 * Find related keywords for each seed keyword, with monthly search volume, keyword difficulty (0-100),
 * CPC in USD, competition and search intent. Uses the project's market. This spends Conqueror credits.
 */
export default async function tool(input: Input) {
  const projectId = await resolveProjectId(input.projectId);
  const results = await researchKeywords(projectId, input.seeds.slice(0, 5));
  return results.map((result) =>
    result.ok
      ? {
          seed: result.seed,
          rows: result.rows.slice(0, 100).map((row) => ({
            keyword: row.keyword,
            searchVolume: row.searchVolume,
            keywordDifficulty: row.keywordDifficulty,
            cpc: row.cpc,
            competition: row.competition,
            intent: row.intent,
          })),
        }
      : result,
  );
}
