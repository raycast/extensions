import { listSavedKeywords } from "../lib/api";
import { resolveProjectId } from "../lib/tool-project";

type Input = {
  /**
   * Only return saved keywords containing this text
   */
  search?: string;
  /**
   * Only return saved keywords with any of these tag names
   */
  tags?: string[];
  /**
   * The Conqueror project id from list-projects. Leave empty to use the user's first project.
   */
  projectId?: string;
};

/**
 * List the keywords saved in a Conqueror project with their search volume, difficulty, CPC and tags.
 * Free: reads data Conqueror already has.
 */
export default async function tool(input: Input) {
  const projectId = await resolveProjectId(input.projectId);
  return listSavedKeywords(projectId, { search: input.search, tags: input.tags, limit: 100 });
}
