import { callToolForAI } from "../mcp/client";

type Input = {
  /**
   * Keyword that matches meeting titles, summaries, the user's own notes and speaker names.
   * It does NOT match words spoken in the transcript. Leave it out to list recent meetings.
   */
  query?: string;
  /** Only meetings that start at or after this ISO 8601 date and time, with an offset or Z. */
  since?: string;
  /** Only meetings that start before this ISO 8601 date and time. For one day, use the next local midnight. */
  until?: string;
  /** Exact attendee email addresses to filter by, separated by commas. */
  attendeeEmails?: string;
  /** How to combine several attendee emails: "any" (default) or "all". */
  attendeeMatch?: "any" | "all";
  /** Which field the query searches: "title", "content" or "both". */
  field?: "title" | "content" | "both";
  /** "modified" (default) sorts by last edit. "start" sorts by when the meeting happened, newest first, in one page. Use "start" for the latest meetings. */
  sort?: "modified" | "start";
  /** Page size. The default is 25 and the maximum is 200. */
  limit?: number;
  /** The next_cursor value from a previous result, to get the next page. */
  cursor?: string;
};

export default async function tool(input: Input) {
  return callToolForAI("search_meetings", {
    query: input.query,
    since: input.since,
    until: input.until,
    attendee_emails: input.attendeeEmails
      ?.split(",")
      .map((email) => email.trim())
      .filter(Boolean),
    attendee_match: input.attendeeMatch,
    field: input.field,
    sort: input.sort,
    limit: input.limit,
    cursor: input.cursor,
  });
}
