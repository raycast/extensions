import { calendar_v3 } from "@googleapis/calendar";

export type CalendarEvent = calendar_v3.Schema$Event & { calendarId: string };

/** An event in List Events. Only the All Calendars view sets `calendarId`. */
export type ListedEvent = calendar_v3.Schema$Event & { calendarId?: string };

/** Where one calendar's stream stands: the page to read next and how many of its events were already listed. */
export type CalendarStreamCursor = { pageToken?: string; offset: number; done: boolean };

/** `timeMin` is fixed on the first page so later page tokens are always read with the same query. */
export type AllCalendarsCursor = { timeMin: string; calendars: Record<string, CalendarStreamCursor> };

export type CalendarPage = { items: calendar_v3.Schema$Event[]; nextPageToken?: string | null };

export type FetchCalendarPage = (calendarId: string, timeMin: string, pageToken?: string) => Promise<CalendarPage>;

/** All-day events start at local midnight, matching how List Events places them in sections. */
export function getEventStartTime(event: calendar_v3.Schema$Event) {
  const value = event.start?.dateTime ?? (event.start?.date ? `${event.start.date}T00:00:00` : undefined);
  return value ? new Date(value).getTime() : Number.NaN;
}

/**
 * Lists the next page of upcoming events across several calendars, merged by start time.
 *
 * Each calendar is read in start-time order. A page only lists events up to the earliest "last event" among the
 * calendars that still have more pages, so an event from a later page can never belong before one already listed.
 * The cursor stores each calendar's page token and how many events of that page were listed, so nothing is
 * skipped or listed twice.
 */
export async function listEventsAcrossCalendars(
  calendarIds: string[],
  fetchPage: FetchCalendarPage,
  cursor?: AllCalendarsCursor,
  now = new Date(),
) {
  const timeMin = cursor?.timeMin ?? now.toISOString();
  const streams = await Promise.all(
    calendarIds.map(async (calendarId) => {
      const state = cursor?.calendars[calendarId] ?? { offset: 0, done: false };
      if (state.done) {
        return { calendarId, state, items: [] as calendar_v3.Schema$Event[], nextPageToken: undefined };
      }

      let { pageToken, offset } = state;
      let page = await fetchPage(calendarId, timeMin, pageToken);
      // Google can return an empty page that still has a next page; skip ahead so it doesn't stall the merge.
      while (page.items.length <= offset && page.nextPageToken) {
        pageToken = page.nextPageToken;
        offset = 0;
        page = await fetchPage(calendarId, timeMin, pageToken);
      }

      return {
        calendarId,
        state: { pageToken, offset, done: false },
        items: page.items.slice(offset),
        nextPageToken: page.nextPageToken ?? undefined,
      };
    }),
  );

  // The calendar whose page ends earliest sets the cutoff. Its whole page is listed, so every page makes progress.
  let cutoff = Infinity;
  let cutoffCalendarId: string | undefined;
  for (const stream of streams) {
    if (!stream.nextPageToken || stream.items.length === 0) continue;
    const lastStart = getEventStartTime(stream.items[stream.items.length - 1]);
    if (cutoffCalendarId === undefined || lastStart < cutoff) {
      cutoff = lastStart;
      cutoffCalendarId = stream.calendarId;
    }
  }

  const events: CalendarEvent[] = [];
  const nextCursor: Record<string, CalendarStreamCursor> = {};

  for (const { calendarId, state, items, nextPageToken } of streams) {
    if (state.done) {
      nextCursor[calendarId] = state;
      continue;
    }

    let taken = 0;
    while (taken < items.length && (calendarId === cutoffCalendarId || !(getEventStartTime(items[taken]) > cutoff))) {
      events.push({ ...items[taken], calendarId });
      taken++;
    }

    if (taken < items.length) {
      nextCursor[calendarId] = { pageToken: state.pageToken, offset: state.offset + taken, done: false };
    } else if (nextPageToken) {
      nextCursor[calendarId] = { pageToken: nextPageToken, offset: 0, done: false };
    } else {
      nextCursor[calendarId] = { offset: 0, done: true };
    }
  }

  events.sort((a, b) => getEventStartTime(a) - getEventStartTime(b));

  return {
    data: events,
    hasMore: Object.values(nextCursor).some((state) => !state.done),
    cursor: { timeMin, calendars: nextCursor } satisfies AllCalendarsCursor,
  };
}
