import { listMeetings } from "../meetings";
import { checkDate, clampLimit, withDetails } from "../meeting-details";

type Input = {
  /** Only meetings on or after this date, as YYYY-MM-DD or ISO 8601. Omit for no lower bound. */
  since?: string;
  /** Only meetings before this date, as YYYY-MM-DD or ISO 8601. Omit for no upper bound. */
  before?: string;
  /** How many meetings to return, newest first. Defaults to 10, at most 25. */
  limit?: number;
};

/**
 * List the user's recent Superwhisper meetings, newest first, with each one's
 * summary and private notes. Use it for questions about recent or dated
 * meetings, like "what did I discuss yesterday?".
 */
export default async function tool(input: Input) {
  const meetings = await listMeetings({
    limit: clampLimit(input.limit, 10, 25),
    since: checkDate(input.since, "since"),
    before: checkDate(input.before, "before"),
  });
  return withDetails(meetings);
}
