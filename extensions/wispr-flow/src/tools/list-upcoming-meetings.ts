import { callToolForAI } from "../mcp/client";

type Input = {
  /** Hours ahead to include. The default is 24 and the maximum is 168 (one week). */
  windowHours?: number;
  /** Page size. The default is 25 and the maximum is 50. */
  limit?: number;
  /** The next_cursor value from a previous result, to get the next page. */
  cursor?: string;
};

export default async function tool(input: Input) {
  return callToolForAI("list_upcoming_meetings", {
    window_hours: input.windowHours,
    limit: input.limit,
    cursor: input.cursor,
  });
}
