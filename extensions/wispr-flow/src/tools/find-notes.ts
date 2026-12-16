import { callToolForAI } from "../mcp/client";

type Input = {
  /** Case-insensitive text to look for. Leave it out to list the most recently changed notes. */
  query?: string;
  /** Which field the query searches: "title", "content" or "both". */
  field?: "title" | "content" | "both";
  /** Page size. */
  limit?: number;
  /** The next_cursor value from a previous result, to get the next page. */
  cursor?: string;
};

export default async function tool(input: Input) {
  return callToolForAI("search_scratchpad_notes", {
    query: input.query,
    field: input.field,
    limit: input.limit,
    cursor: input.cursor,
  });
}
