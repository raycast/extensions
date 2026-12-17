import { Tool } from "@raycast/api";
import { addProject, toolContext } from "../api/aiTools.service";

type Input = {
  /** Project name, used as the note's file name. */
  name: string;
  /** One line on what the project covers; helps route future tasks to it. */
  description?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `Create project "${input.name}"?`,
  info: input.description ? [{ name: "Description", value: input.description }] : undefined,
});

/** Create a project note. Only when the user asks for a new project. */
export default async function tool(input: Input) {
  return addProject(await toolContext(), input.name, input.description);
}
