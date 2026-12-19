import { Tool } from "@raycast/api";
import { listProjects, saveKeywords } from "../lib/api";
import { resolveProjectId } from "../lib/tool-project";

type Input = {
  /**
   * The keywords to save, up to 100
   */
  keywords: string[];
  /**
   * Optional tag names to attach to every saved keyword
   */
  tags?: string[];
  /**
   * The Conqueror project id from list-projects. Leave empty to use the user's first project.
   */
  projectId?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const projectId = await resolveProjectId(input.projectId);
  const project = (await listProjects()).find((item) => item.id === projectId);
  return {
    message: `Save ${input.keywords.length} keyword${input.keywords.length === 1 ? "" : "s"} to Conqueror?`,
    info: [
      { name: "Project", value: project?.name ?? projectId },
      { name: "Keywords", value: input.keywords.slice(0, 10).join(", ") },
      ...(input.tags && input.tags.length > 0 ? [{ name: "Tags", value: input.tags.join(", ") }] : []),
    ],
  };
};

/**
 * Save keywords to a Conqueror project so the user can track them there.
 */
export default async function tool(input: Input) {
  const projectId = await resolveProjectId(input.projectId);
  return saveKeywords(projectId, input.keywords.slice(0, 100), input.tags);
}
