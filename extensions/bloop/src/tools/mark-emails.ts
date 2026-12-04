import * as bloop from "../lib/bloop";

type Input = {
  /** The ids of the emails, from search-emails or list-emails. */
  ids: string[];
  /** What to mark them as. */
  as: "read" | "unread" | "flagged" | "unflagged";
};

/** Marks emails as read or unread, or flags or unflags them. */
export default async function tool(input: Input) {
  return bloop.mark(input.as, input.ids);
}
