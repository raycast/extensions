import { toolEvent, withLeaf } from "../lib/ai";
import { toolRange } from "../lib/tool-input";
import { startOfDay, toIsoLocal } from "../lib/time";

type Input = {
  /**
   * Where to start looking, as an ISO 8601 date or date-time in the user's time zone, like 2026-12-10 or
   * 2026-12-10T15:00:00. Defaults to the start of today.
   */
  start?: string;
  /**
   * Where to stop looking, in the same form. A date alone includes that whole day. Defaults to 7 days after the start.
   */
  end?: string;
  /** Only these calendars, by ID from Get Calendars. Leave empty for every calendar. */
  calendarIds?: string[];
  /** Only events whose title contains this text, ignoring case. */
  query?: string;
};

/** Events in Leaf Calendar between two times, soonest first, including ones already going on at the start. */
export default async function tool(input: Input) {
  const { start, end } = toolRange(input, startOfDay(new Date()), 7);
  const query = input.query?.trim().toLowerCase();

  return withLeaf(async (client) => {
    const calendars = await client.call("calendars.list");
    const events = await client.call("events.list", {
      start: toIsoLocal(start),
      end: toIsoLocal(end),
      calendarIds: input.calendarIds?.length ? input.calendarIds : undefined,
    });

    return events
      .filter((event) => !query || event.title.toLowerCase().includes(query))
      .map((event) => toolEvent(event, calendars));
  });
}
