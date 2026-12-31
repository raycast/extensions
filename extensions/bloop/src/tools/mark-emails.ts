import { Tool } from "@raycast/api";
import * as bloop from "../lib/bloop";

type Input = {
  /** The ids of the emails, from search-emails or list-emails. */
  ids: string[];
  /** What to mark them as: "read", "unread", "flagged" or "unflagged". */
  as: "read" | "unread" | "flagged" | "unflagged";
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `Mark ${input.ids.length} ${input.ids.length === 1 ? "email" : "emails"} as ${input.as}?`,
});

/** Marks emails as read or unread, or flags or unflags them. */
export default async function tool(input: Input) {
  return bloop.mark(input.as, input.ids);
}
