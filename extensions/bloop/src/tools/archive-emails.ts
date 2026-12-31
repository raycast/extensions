import { Tool } from "@raycast/api";
import * as bloop from "../lib/bloop";

type Input = {
  /** The ids of the emails to archive, from search-emails or list-emails. */
  ids: string[];
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `Archive ${input.ids.length} ${input.ids.length === 1 ? "email" : "emails"}?`,
});

/** Archives emails: takes them out of the inbox and keeps them. Undo with undo-last-change. */
export default async function tool(input: Input) {
  return bloop.archive(input.ids);
}
