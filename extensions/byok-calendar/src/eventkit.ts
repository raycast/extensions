import {
  createEvent as swiftCreateEvent,
  listCalendars as swiftListCalendars,
  listEvents as swiftListEvents,
} from "swift:../swift/EventKitBridge";
import { CalendarInfo, CreatedEventResult, CreateEventPayload, ExistingCalendarEvent } from "./types";

export class EventKitError extends Error {
  readonly code: string;

  constructor(message: string, code = "EVENTKIT_ERROR") {
    super(message);
    this.name = "EventKitError";
    this.code = code;
  }
}

function toEventKitError(err: unknown): EventKitError {
  const raw = err instanceof Error ? err.message : String(err);
  const match = raw.match(/\[([A-Z0-9_]+)\]\s*(.+)/s);
  if (match) {
    return new EventKitError(match[2].trim(), match[1]);
  }
  return new EventKitError(raw || "EventKit operation failed.");
}

export async function listCalendars(): Promise<CalendarInfo[]> {
  try {
    return await swiftListCalendars();
  } catch (err) {
    throw toEventKitError(err);
  }
}

export async function createCalendarEvent(payload: CreateEventPayload): Promise<CreatedEventResult> {
  try {
    return await swiftCreateEvent(payload);
  } catch (err) {
    throw toEventKitError(err);
  }
}

export async function listCalendarEvents(startDate: string, endDate: string): Promise<ExistingCalendarEvent[]> {
  try {
    return await swiftListEvents({ startDate, endDate });
  } catch (err) {
    throw toEventKitError(err);
  }
}
