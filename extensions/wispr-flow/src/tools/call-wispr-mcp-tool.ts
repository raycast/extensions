import { Action, Tool } from "@raycast/api";
import { callToolForAI, isReadOnlyTool } from "../mcp/client";

type Input = {
  /**
   * The exact MCP tool name, for example "list_folders", "list_folder_meetings",
   * "get_meeting_by_calendar_id", "get_meeting_participants_enriched", "search_memory" or "add_to_meeting_notes".
   * Use the List Wispr MCP Tools tool first to see the names and input schemas.
   */
  toolName: string;
  /** The tool's arguments as a JSON object string, for example {"folder_id":"abc"}. Use {} for none. */
  argumentsJson?: string;
};

function parseArguments(argumentsJson: string | undefined) {
  if (!argumentsJson?.trim()) return {};
  const parsed: unknown = JSON.parse(argumentsJson);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("argumentsJson must be a JSON object.");
  }
  return parsed as Record<string, unknown>;
}

export default async function tool(input: Input) {
  return callToolForAI(input.toolName, parseArguments(input.argumentsJson));
}

/** Asks first for any tool that is not clearly a read, such as add_ or update_ tools. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  if (isReadOnlyTool({ name: input.toolName })) return undefined;
  return {
    style: /^(delete|remove)_/.test(input.toolName)
      ? Action.Style.Destructive
      : Action.Style.Regular,
    message: `Call the Wispr Flow tool "${input.toolName}"? It may add or change data in your Wispr Flow account.`,
    info: [
      { name: "Tool", value: input.toolName },
      { name: "Arguments", value: input.argumentsJson ?? "{}" },
    ],
  };
};
