import { LocalStorage } from "@raycast/api";
import { CalendarInfo } from "./types";

const SAVED_DEFAULT_CALENDAR_KEY = "byok-calendar.default-calendar.v1";

interface SavedDefaultCalendarRecord {
  calendarId: string;
  calendarLabel?: string;
}

export interface SavedDefaultCalendar {
  calendarId: string | null;
  calendarLabel?: string;
}

/**
 * Loads the persisted default calendar from Raycast LocalStorage.
 * Stores both calendarId (EventKit UUID) and "Title (Source)" label as a fallback
 * if macOS re-syncs an account and assigns a new identifier.
 */
export async function getSavedDefaultCalendar(): Promise<SavedDefaultCalendar> {
  try {
    const raw = await LocalStorage.getItem<string>(SAVED_DEFAULT_CALENDAR_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedDefaultCalendarRecord>;
      if (typeof parsed.calendarId === "string" && parsed.calendarId.trim().length > 0) {
        return {
          calendarId: parsed.calendarId,
          calendarLabel: typeof parsed.calendarLabel === "string" ? parsed.calendarLabel : undefined,
        };
      }
    }
  } catch {
    // Ignore malformed LocalStorage entry and fall back to macOS system default
  }
  return { calendarId: null };
}

export async function saveDefaultCalendar(calendar: CalendarInfo | null): Promise<void> {
  if (!calendar) {
    await LocalStorage.removeItem(SAVED_DEFAULT_CALENDAR_KEY);
    return;
  }
  const calendarLabel = calendar.source ? `${calendar.title} (${calendar.source})` : calendar.title;
  const record: SavedDefaultCalendarRecord = {
    calendarId: calendar.id,
    calendarLabel,
  };
  await LocalStorage.setItem(SAVED_DEFAULT_CALENDAR_KEY, JSON.stringify(record));
}
