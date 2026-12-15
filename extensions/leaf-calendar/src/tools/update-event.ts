import { Tool } from "@raycast/api";
import { calendarName, toolEvent, withLeaf } from "../lib/ai";
import type { LeafClient } from "../lib/rpc";
import { editedGuests, editedSpan, formatEventTime, SCOPE_NAMES } from "../lib/tool-input";
import type { MoveScope } from "../lib/types";

type Input = {
  /** The event's ID from Get Events. */
  id: string;
  /** A new title. */
  title?: string;
  /**
   * A new start, as an ISO 8601 date-time in the user's time zone, like 2026-12-10T15:00:00, or a date for an all-day
   * event. Without a new end, the event keeps its length.
   */
  start?: string;
  /** A new end, in the same form. For an all-day event, the last day it covers. */
  end?: string;
  /** True to make it all-day, false to give it times (then give a start and an end). */
  allDay?: boolean;
  /** Move it to this calendar, by ID from Get Calendars. */
  calendarId?: string;
  /** A new location. An empty string clears it. */
  location?: string;
  /** New notes. An empty string clears them. */
  description?: string;
  /** Email addresses to invite. Find them with Search People; never guess one. */
  addGuests?: string[];
  /** Email addresses to take off the guest list. */
  removeGuests?: string[];
  /** True to add a Google Meet link, false to remove it. */
  meet?: boolean;
  /** For a repeating event, what to change: "this" occurrence (the default), "following" ones too, or "all" of them. */
  scope?: MoveScope;
  /** Whether guests get an email about the change. Defaults to true. */
  notifyGuests?: boolean;
};

// The Event As It Is, And What To Send: Only What Changes, As The Edit Form Does
async function plan(client: LeafClient, input: Input) {
  const event = await client.call("events.get", { id: input.id });
  const allDay = input.allDay ?? event.allDay;
  const span = editedSpan(event, input);
  const guests = editedGuests(
    event.guests.map((guest) => guest.email),
    input.addGuests,
    input.removeGuests,
  );
  const hasGuests = event.guests.length > 0 || !!guests?.length;
  const hasMeet = !!event.meetingLink?.startsWith("https://meet.google.com/");

  return {
    event,
    span: span && { ...span, allDay },
    changes: {
      id: event.id,
      ...span,
      title: input.title?.trim() || undefined,
      calendarId: input.calendarId || undefined,
      location: input.location?.trim(),
      description: input.description?.trim(),
      guests,
      meet: input.meet === undefined || input.meet === hasMeet ? undefined : input.meet,
      scope: input.scope,
      notifyGuests: hasGuests ? (input.notifyGuests ?? true) : undefined,
    },
  };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const { event, span, changes, calendars } = await withLeaf(async (client) => {
    const planned = await plan(client, input);
    return { ...planned, calendars: planned.changes.calendarId ? await client.call("calendars.list") : [] };
  });
  const cleared = (value?: string) => (value === undefined ? undefined : value || "Removed");

  return {
    message: `Change ${event.title || "this event"}?`,
    info: [
      { name: "Title", value: changes.title },
      { name: "When", value: span && formatEventTime(span) },
      { name: "Calendar", value: changes.calendarId && calendarName(calendars, changes.calendarId) },
      { name: "Location", value: cleared(changes.location) },
      { name: "Notes", value: cleared(changes.description) },
      { name: "Guests", value: changes.guests && (changes.guests.join(", ") || "None") },
      { name: "Google Meet", value: changes.meet === undefined ? undefined : changes.meet ? "Added" : "Removed" },
      { name: "Repeating", value: input.scope && SCOPE_NAMES[input.scope] },
      {
        name: "Email to Guests",
        value: changes.notifyGuests === undefined ? undefined : changes.notifyGuests ? "Sent" : "Not sent",
      },
    ],
  };
};

/** Changes an event in Leaf Calendar: its title, time, calendar, location, notes, guests or Google Meet link. */
export default async function tool(input: Input) {
  return withLeaf(async (client) => {
    const { changes } = await plan(client, input);
    const { id } = await client.call("events.update", changes);
    if (!id) {
      return { updated: true };
    }

    const calendars = await client.call("calendars.list");
    return toolEvent(await client.call("events.get", { id }), calendars);
  });
}
