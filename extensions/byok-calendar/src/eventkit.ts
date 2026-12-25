import {
  createEvent as swiftCreateEvent,
  listCalendars as swiftListCalendars,
  listEvents as swiftListEvents,
} from "swift:../swift/EventKitBridge";
import {
  CalendarInfo,
  CreatedEventResult,
  CreateEventPayload,
  ExistingCalendarEvent,
  ScheduleFetchResult,
} from "./types";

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

export interface ListCalendarEventsOptions {
  focusStartDate?: string;
  focusEndDate?: string;
}

export async function listCalendarEvents(
  startDate: string,
  endDate: string,
  options?: ListCalendarEventsOptions,
): Promise<ScheduleFetchResult> {
  try {
    const raw = await swiftListEvents({
      startDate,
      endDate,
      ...(options?.focusStartDate ? { focusStartDate: options.focusStartDate } : {}),
      ...(options?.focusEndDate ? { focusEndDate: options.focusEndDate } : {}),
    });
    if (Array.isArray(raw)) {
      const events = raw as ExistingCalendarEvent[];
      return {
        events,
        windowStart: startDate,
        windowEnd: endDate,
        effectiveWindowEnd: endDate,
        truncated: false,
        windowClamped: false,
        focusCovered: true,
        totalMatched: events.length,
      };
    }
    const resp = raw as Partial<ScheduleFetchResult>;
    const events = Array.isArray(resp.events) ? resp.events : [];
    const truncated = Boolean(resp.truncated);
    const windowClamped = Boolean(resp.windowClamped);
    return {
      events,
      windowStart: typeof resp.windowStart === "string" ? resp.windowStart : startDate,
      windowEnd: typeof resp.windowEnd === "string" ? resp.windowEnd : endDate,
      effectiveWindowEnd: typeof resp.effectiveWindowEnd === "string" ? resp.effectiveWindowEnd : endDate,
      truncated,
      windowClamped,
      focusCovered: typeof resp.focusCovered === "boolean" ? resp.focusCovered : !truncated && !windowClamped,
      totalMatched: typeof resp.totalMatched === "number" ? resp.totalMatched : events.length,
    };
  } catch (err) {
    throw toEventKitError(err);
  }
}
