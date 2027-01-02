import { callToolForAI } from "../mcp/client";

type Input = {
  /** Keyword to match against event titles and descriptions. */
  query?: string;
  /** Only events that start at or after this ISO 8601 date and time, with an offset or Z. */
  since?: string;
  /** Only events that start before this ISO 8601 date and time. For one day, use the next local midnight. */
  until?: string;
  /** Exact attendee email addresses to filter by, separated by commas. */
  attendeeEmails?: string;
  /** How to combine several attendee emails: "any" (default) or "all". */
  attendeeMatch?: "any" | "all";
  /** Page size. The default is 25 and the maximum is 200. */
  limit?: number;
  /** The next_cursor value from a previous result, to get the next page. */
  cursor?: string;
};

export default async function tool(input: Input) {
  return callToolForAI("search_calendar_events", {
    query: input.query,
    since: input.since,
    until: input.until,
    attendee_emails: input.attendeeEmails
      ?.split(",")
      .map((email) => email.trim())
      .filter(Boolean),
    attendee_match: input.attendeeMatch,
    limit: input.limit,
    cursor: input.cursor,
  });
}
