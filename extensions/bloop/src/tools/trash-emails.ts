import { Action, Tool } from "@raycast/api";
import * as bloop from "../lib/bloop";

type Input = {
  /** The ids of the emails to move to Trash, from search-emails or list-emails. */
  ids: string[];
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  style: Action.Style.Destructive,
  message: `Move ${input.ids.length} ${input.ids.length === 1 ? "email" : "emails"} to Trash?`,
});

/** Moves emails to Trash. Undo with undo-last-change. Prefer archive-emails unless the person says delete or trash. */
export default async function tool(input: Input) {
  return bloop.trash(input.ids);
}
