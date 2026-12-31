import { withLeaf } from "../lib/ai";
import { toolRange } from "../lib/tool-input";
import { toIsoLocal } from "../lib/time";

type Input = {
  /**
   * Where to start looking, as an ISO 8601 date or date-time in the user's time zone, like 2026-12-11 or
   * 2026-12-11T09:00:00. Defaults to now.
   */
  start?: string;
  /** Where to stop looking, in the same form. A date alone includes that whole day. Defaults to 7 days ahead. */
  end?: string;
  /** Only free stretches at least this many minutes long. */
  minutes?: number;
};

/** Free stretches in the user's calendars between two times, as Leaf Calendar works them out. */
export default async function tool(input: Input) {
  const { start, end } = toolRange(input, new Date(), 7);
  if (input.minutes !== undefined && !(Number.isInteger(input.minutes) && input.minutes > 0)) {
    throw new Error("Minutes must be a whole number above 0.");
  }

  return withLeaf((client) =>
    client.call("availability.free", { start: toIsoLocal(start), end: toIsoLocal(end), minutes: input.minutes }),
  );
}
