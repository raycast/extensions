import { searchMeetings } from "../meetings";
import { checkDate, clampLimit, withDetails } from "../meeting-details";

type Input = {
  /**
   * Words to look for in meeting titles, summaries, notes, attendees and
   * speakers, like "pricing" or "Priya roadmap". Every word must match.
   */
  query: string;
  /** Only meetings on or after this date, as YYYY-MM-DD or ISO 8601. */
  since?: string;
  /** Only meetings before this date, as YYYY-MM-DD or ISO 8601. */
  before?: string;
  /** How many meetings to return, newest first. Defaults to 10, at most 25. */
  limit?: number;
};

/**
 * Search the user's Superwhisper meetings by topic, person or title, and
 * return each match with its summary and private notes.
 */
export default async function tool(input: Input) {
  const meetings = await searchMeetings(input.query, {
    limit: clampLimit(input.limit, 10, 25),
    since: checkDate(input.since, "since"),
    before: checkDate(input.before, "before"),
  });
  return withDetails(meetings);
}
