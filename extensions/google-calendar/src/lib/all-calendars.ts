import { calendar_v3 } from "@googleapis/calendar";

export type CalendarEvent = calendar_v3.Schema$Event & { calendarId: string };

/** An event in List Events. Only the All Calendars view sets `calendarId`. */
export type ListedEvent = calendar_v3.Schema$Event & { calendarId?: string };

/**
 * Where one calendar's stream stands: events already fetched but not listed yet, and the token of the page after them.
 * Keeping the fetched events (instead of an offset into the page) means a page is never fetched twice, so events
 * added or deleted elsewhere in the meantime can't shift what gets listed.
 */
export type CalendarStreamCursor = { pending: calendar_v3.Schema$Event[]; nextPageToken?: string; done: boolean };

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
 * Events past that point stay in the cursor and are listed on a later page without fetching them again.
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
      const state = cursor?.calendars[calendarId];
      if (state?.done) {
        return { calendarId, done: true, items: [] as calendar_v3.Schema$Event[], nextPageToken: undefined };
      }

      let items = state?.pending ?? [];
      let nextPageToken = state?.nextPageToken;
      let isFirstPage = !state;
      // Fetch only when nothing is buffered. Google can return an empty page that still has a next page; keep going
      // so it doesn't stall the merge.
      while (items.length === 0 && (isFirstPage || nextPageToken)) {
        const page = await fetchPage(calendarId, timeMin, isFirstPage ? undefined : nextPageToken);
        isFirstPage = false;
        items = page.items;
        nextPageToken = page.nextPageToken ?? undefined;
      }

      return { calendarId, done: false, items, nextPageToken };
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

  for (const { calendarId, done, items, nextPageToken } of streams) {
    if (done) {
      nextCursor[calendarId] = { pending: [], done: true };
      continue;
    }

    let taken = 0;
    while (taken < items.length && (calendarId === cutoffCalendarId || !(getEventStartTime(items[taken]) > cutoff))) {
      events.push({ ...items[taken], calendarId });
      taken++;
    }

    const pending = items.slice(taken);
    nextCursor[calendarId] =
      pending.length > 0 || nextPageToken ? { pending, nextPageToken, done: false } : { pending: [], done: true };
  }

  events.sort((a, b) => getEventStartTime(a) - getEventStartTime(b));

  return {
    data: events,
    hasMore: Object.values(nextCursor).some((state) => !state.done),
    cursor: { timeMin, calendars: nextCursor } satisfies AllCalendarsCursor,
  };
}
