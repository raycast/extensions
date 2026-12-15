import { Tool } from "@raycast/api";
import { calendarName, withLeaf } from "../lib/ai";
import { formatEventTime, newGuests, parseToolTime, spanForTool } from "../lib/tool-input";
import { spanToApi } from "../lib/time";

type Input = {
  /** The event's title. */
  title: string;
  /**
   * When it starts, as an ISO 8601 date-time in the user's time zone, like 2026-12-10T15:00:00. For an all-day event,
   * a date like 2026-12-10.
   */
  start: string;
  /** When it ends, in the same form. For an all-day event, the last day it covers (the start date for one day). */
  end: string;
  /** True for an all-day event. */
  allDay?: boolean;
  /** The calendar's ID from Get Calendars. Leave empty for Leaf Calendar's default calendar. */
  calendarId?: string;
  /** Where it happens. */
  location?: string;
  /** Notes for the event. */
  description?: string;
  /** Guests' email addresses. Find them with Search People; never guess one. */
  guests?: string[];
  /** Whether guests get an invitation email. Defaults to true. */
  notifyGuests?: boolean;
  /** True to add a Google Meet link. */
  meet?: boolean;
};

function params(input: Input) {
  const allDay = input.allDay ?? false;
  const guests = newGuests(input.guests);
  return {
    title: input.title.trim(),
    ...spanToApi(parseToolTime(input.start, "start"), parseToolTime(input.end, "end"), allDay),
    allDay,
    calendarId: input.calendarId || undefined,
    location: input.location?.trim() || undefined,
    description: input.description?.trim() || undefined,
    guests,
    notifyGuests: guests ? (input.notifyGuests ?? true) : undefined,
    meet: input.meet || undefined,
  };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const { allDay, ...event } = params(input);
  const calendars = await withLeaf((client) => client.call("calendars.list"));
  return {
    message: `Create ${event.title || "this event"}?`,
    info: [
      { name: "Title", value: event.title },
      { name: "When", value: formatEventTime({ ...event, allDay }) },
      { name: "Calendar", value: calendarName(calendars, event.calendarId) },
      { name: "Location", value: event.location },
      { name: "Notes", value: event.description },
      { name: "Guests", value: event.guests?.join(", ") },
      { name: "Invitations", value: event.guests ? (event.notifyGuests ? "Sent" : "Not sent") : undefined },
      { name: "Google Meet", value: event.meet ? "Added" : undefined },
    ],
  };
};

/** Adds an event to one of the user's calendars in Leaf Calendar. */
export default async function tool(input: Input) {
  const { allDay, ...event } = params(input);
  const { id } = await withLeaf((client) => client.call("events.create", event));
  return { id, title: event.title, ...spanForTool({ ...event, allDay }), allDay };
}
