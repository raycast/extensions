import { describeError, leaf } from "./leaf";
import { LeafError, type LeafClient } from "./rpc";
import { spanForTool } from "./tool-input";
import type { Calendar, LeafEvent } from "./types";

/**
 * Runs an AI tool's calls to Leaf Calendar, then lets go of the pipe. Leaf Calendar's errors come back as the same
 * advice the commands show, so Raycast AI can pass it on.
 */
export async function withLeaf<T>(work: (client: LeafClient) => Promise<T>): Promise<T> {
  try {
    return await work(leaf());
  } catch (error) {
    if (!(error instanceof LeafError)) {
      throw error;
    }

    const { title, message } = describeError(error);
    throw new Error(`${title}. ${message}`);
  } finally {
    leaf().close();
  }
}

/** An event as Raycast AI reads it: its calendar by name, all-day events ending on their last day. */
export function toolEvent(event: LeafEvent, calendars: Calendar[]) {
  return {
    id: event.id,
    title: event.title || "(No title)",
    ...spanForTool(event),
    allDay: event.allDay,
    calendar: calendars.find((calendar) => calendar.id === event.calendarId)?.name ?? event.calendarId,
    location: event.location,
    meetingLink: event.meetingLink,
    myResponse: event.response,
  };
}

/** A calendar's name for a confirmation, or Leaf Calendar's default when none is picked. */
export function calendarName(calendars: Calendar[], id?: string): string {
  const calendar = id ? calendars.find((c) => c.id === id) : calendars.find((c) => c.isDefault);
  return calendar?.name ?? id ?? "Default calendar";
}
