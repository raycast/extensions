import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calendar_v3 } from "@googleapis/calendar";
import {
  AllCalendarsCursor,
  CalendarPage,
  FetchCalendarPage,
  getEventStartTime,
  listEventsAcrossCalendars,
} from "./all-calendars";

const NOW = new Date("2026-12-07T08:00:00Z");

function timed(id: string, iso: string): calendar_v3.Schema$Event {
  return { id, summary: id, start: { dateTime: iso } };
}

/** Serves each calendar's events in start order, `pageSize` at a time, like `events.list` with `orderBy: startTime`. */
function fakeCalendars(calendars: Record<string, calendar_v3.Schema$Event[]>, pageSize: number) {
  const calls: Array<{ calendarId: string; timeMin: string; pageToken?: string }> = [];
  const fetchPage: FetchCalendarPage = async (calendarId, timeMin, pageToken) => {
    calls.push({ calendarId, timeMin, pageToken });
    const events = [...(calendars[calendarId] ?? [])].sort((a, b) => getEventStartTime(a) - getEventStartTime(b));
    const start = pageToken ? Number(pageToken) : 0;
    const end = start + pageSize;
    return { items: events.slice(start, end), nextPageToken: end < events.length ? String(end) : undefined };
  };
  return { fetchPage, calls };
}

async function listAllPages(calendarIds: string[], fetchPage: FetchCalendarPage) {
  const pages: string[][] = [];
  let cursor: AllCalendarsCursor | undefined;
  for (let i = 0; i < 100; i++) {
    const page = await listEventsAcrossCalendars(calendarIds, fetchPage, cursor, NOW);
    pages.push(page.data.map((event) => `${event.calendarId}:${event.id}`));
    if (!page.hasMore) return { pages, events: pages.flat() };
    cursor = page.cursor;
  }
  throw new Error("Pagination did not finish");
}

describe("listEventsAcrossCalendars", () => {
  it("merges events from every calendar by start time and tags each with its calendar", async () => {
    const { fetchPage } = fakeCalendars(
      {
        work: [timed("standup", "2026-12-07T09:00:00Z"), timed("review", "2026-12-07T15:00:00Z")],
        family: [timed("dinner", "2026-12-07T18:00:00Z"), timed("dentist", "2026-12-07T11:00:00Z")],
      },
      50,
    );

    const page = await listEventsAcrossCalendars(["work", "family"], fetchPage, undefined, NOW);

    assert.deepEqual(
      page.data.map((event) => [event.calendarId, event.id]),
      [
        ["work", "standup"],
        ["family", "dentist"],
        ["work", "review"],
        ["family", "dinner"],
      ],
    );
    assert.equal(page.hasMore, false);
  });

  it("places all-day events at the start of their day", async () => {
    const { fetchPage } = fakeCalendars(
      {
        work: [timed("late", "2026-12-08T23:00:00")],
        holidays: [{ id: "holiday", start: { date: "2026-12-08" } }],
      },
      50,
    );

    const page = await listEventsAcrossCalendars(["work", "holidays"], fetchPage, undefined, NOW);

    assert.deepEqual(
      page.data.map((event) => event.id),
      ["holiday", "late"],
    );
  });

  it("pages through calendars of different sizes in order, without gaps or duplicates", async () => {
    const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}T10:00:00Z`;
    const calendars = {
      busy: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => timed(`busy-${n}`, day(n + 7))),
      quiet: [timed("quiet-1", "2026-12-09T12:00:00Z"), timed("quiet-2", day(20))],
      empty: [],
    };
    const { fetchPage } = fakeCalendars(calendars, 3);

    const { pages, events } = await listAllPages(["busy", "quiet", "empty"], fetchPage);

    assert.ok(pages.length > 1, "expected more than one page");
    assert.deepEqual(events, [
      "busy:busy-1",
      "busy:busy-2",
      "quiet:quiet-1",
      "busy:busy-3",
      "busy:busy-4",
      "busy:busy-5",
      "busy:busy-6",
      "busy:busy-7",
      "busy:busy-8",
      "quiet:quiet-2",
    ]);
  });

  it("keeps the first page's timeMin and stops reading finished calendars", async () => {
    const { fetchPage, calls } = fakeCalendars(
      {
        long: [1, 2, 3, 4].map((n) => timed(`long-${n}`, `2026-12-1${n}T10:00:00Z`)),
        short: [timed("short-1", "2026-12-10T09:00:00Z")],
      },
      2,
    );

    await listAllPages(["long", "short"], fetchPage);

    assert.deepEqual(new Set(calls.map((call) => call.timeMin)), new Set([NOW.toISOString()]));
    assert.equal(calls.filter((call) => call.calendarId === "short").length, 1);
  });

  it("skips empty pages that still have a next page", async () => {
    const fetchPage: FetchCalendarPage = async (calendarId, timeMin, pageToken) => {
      if (calendarId === "a" && !pageToken) return { items: [], nextPageToken: "next" };
      if (calendarId === "a") return { items: [timed("a-1", "2026-12-09T10:00:00Z")] };
      return { items: [timed("b-1", "2026-12-08T10:00:00Z")] };
    };

    const page = await listEventsAcrossCalendars(["a", "b"], fetchPage, undefined, NOW);

    assert.deepEqual(
      page.data.map((event) => event.id),
      ["b-1", "a-1"],
    );
    assert.equal(page.hasMore, false);
  });

  it("doesn't skip events when a partly listed page changes before the next page", async () => {
    // Page tokens that don't depend on what's left on earlier pages, like Google's.
    const pages: Record<string, CalendarPage> = {
      "busy:": {
        items: [timed("b1", "2026-12-08T10:00:00Z"), timed("b2", "2026-12-10T10:00:00Z")],
        nextPageToken: "b2",
      },
      "busy:b2": { items: [timed("b3", "2026-12-12T10:00:00Z")] },
      "quiet:": {
        items: [timed("q1", "2026-12-09T10:00:00Z"), timed("q2", "2026-12-13T10:00:00Z")],
        nextPageToken: "q2",
      },
      "quiet:q2": { items: [timed("q3", "2026-12-14T10:00:00Z")] },
    };
    const fetchPage: FetchCalendarPage = async (calendarId, timeMin, pageToken) =>
      pages[`${calendarId}:${pageToken ?? ""}`];

    const first = await listEventsAcrossCalendars(["busy", "quiet"], fetchPage, undefined, NOW);
    assert.deepEqual(
      first.data.map((event) => event.id),
      ["b1", "q1", "b2"],
    );

    // Another client deletes q1, which was already listed, so quiet's first page now starts at q2.
    pages["quiet:"] = { items: [timed("q2", "2026-12-13T10:00:00Z")], nextPageToken: "q2" };

    const events: string[] = [];
    let cursor: AllCalendarsCursor | undefined = first.cursor;
    while (cursor) {
      const page = await listEventsAcrossCalendars(["busy", "quiet"], fetchPage, cursor, NOW);
      events.push(...page.data.map((event) => event.id ?? ""));
      cursor = page.hasMore ? page.cursor : undefined;
    }

    assert.deepEqual(events, ["b3", "q2", "q3"]);
  });

  it("returns no events when there are no visible calendars", async () => {
    const page = await listEventsAcrossCalendars([], async () => ({ items: [] }), undefined, NOW);

    assert.deepEqual(page.data, []);
    assert.equal(page.hasMore, false);
  });

  it("fails when a calendar can't be loaded instead of hiding its events", async () => {
    const fetchPage: FetchCalendarPage = async (calendarId) => {
      if (calendarId === "shared") throw new Error("Forbidden");
      return { items: [timed("mine", "2026-12-08T10:00:00Z")] };
    };

    await assert.rejects(listEventsAcrossCalendars(["primary", "shared"], fetchPage, undefined, NOW), /Forbidden/);
  });

  it("lists every event exactly once in start order for random calendars", async () => {
    let seed = 42;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };

    for (let run = 0; run < 200; run++) {
      const calendars: Record<string, calendar_v3.Schema$Event[]> = {};
      const calendarCount = 1 + Math.floor(random() * 5);
      for (let c = 0; c < calendarCount; c++) {
        const eventCount = Math.floor(random() * 30);
        calendars[`cal${c}`] = Array.from({ length: eventCount }, (_, e) =>
          // Hour-level times so different calendars often share a start time.
          timed(`e${e}`, new Date(NOW.getTime() + Math.floor(random() * 72) * 3_600_000).toISOString()),
        );
      }
      const { fetchPage } = fakeCalendars(calendars, 1 + Math.floor(random() * 6));
      const ids = Object.keys(calendars);

      const { events } = await listAllPages(ids, fetchPage);

      const expected = ids.flatMap((id) => calendars[id].map((event) => `${id}:${event.id}`));
      assert.deepEqual([...events].sort(), [...expected].sort(), `run ${run}: events missing or repeated`);

      const startOf = (key: string) => {
        const [calendarId, eventId] = key.split(":");
        return getEventStartTime(calendars[calendarId].find((event) => event.id === eventId)!);
      };
      const starts = events.map(startOf);
      assert.ok(
        starts.every((start, i) => i === 0 || starts[i - 1] <= start),
        `run ${run}: events out of order`,
      );
    }
  });
});
