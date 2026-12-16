import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  AgendaEvent,
  dedupeAgendaEvents,
  formatAgendaTime,
  getAgendaItemId,
  getMeetingUrl,
  isHappeningNow,
  selectTodaysAgenda,
} from "./agenda";

// Wednesday 16 December 2026, 14:00 local time.
const now = new Date(2026, 11, 16, 14, 0, 0);

function timed(id: string, start: Date, end: Date, extra: Partial<AgendaEvent> = {}): AgendaEvent {
  return {
    id,
    calendarId: "primary",
    summary: id,
    start: { dateTime: start.toISOString() },
    end: { dateTime: end.toISOString() },
    ...extra,
  };
}

const at = (day: number, hours: number, minutes = 0) => new Date(2026, 11, day, hours, minutes);

describe("selectTodaysAgenda", () => {
  it("keeps upcoming and ongoing events, and drops finished ones", () => {
    const events = [
      timed("finished", at(16, 9), at(16, 10)),
      timed("ongoing", at(16, 13, 30), at(16, 14, 30)),
      timed("later", at(16, 16), at(16, 17)),
    ];
    assert.deepEqual(
      selectTodaysAgenda(events, now).map((event) => event.id),
      ["ongoing", "later"],
    );
  });

  it("keeps an event that started yesterday and is still running", () => {
    const overnight = timed("overnight", at(15, 23), at(16, 15));
    assert.deepEqual(
      selectTodaysAgenda([overnight], now).map((event) => event.id),
      ["overnight"],
    );
  });

  it("drops events that start tomorrow", () => {
    assert.deepEqual(selectTodaysAgenda([timed("tomorrow", at(17, 9), at(17, 10))], now), []);
  });

  it("keeps today's all-day events for the whole day and puts them first", () => {
    const allDay: AgendaEvent = {
      id: "all-day",
      calendarId: "primary",
      start: { date: "2026-12-16" },
      end: { date: "2026-12-17" },
    };
    const yesterday: AgendaEvent = {
      id: "yesterday",
      calendarId: "primary",
      start: { date: "2026-12-15" },
      end: { date: "2026-12-16" },
    };
    const multiDay: AgendaEvent = {
      id: "multi-day",
      calendarId: "primary",
      start: { date: "2026-12-14" },
      end: { date: "2026-12-18" },
    };
    const lateEvening = new Date(2026, 11, 16, 23, 30);
    const result = selectTodaysAgenda(
      [timed("later", at(16, 23, 45), at(17, 0, 30)), yesterday, allDay, multiDay],
      lateEvening,
    );
    assert.deepEqual(
      result.map((event) => event.id),
      ["all-day", "multi-day", "later"],
    );
  });

  it("hides declined and cancelled events unless declined events are requested", () => {
    const declined = timed("declined", at(16, 15), at(16, 16), {
      attendees: [{ self: true, responseStatus: "declined" }],
    });
    const cancelled = timed("cancelled", at(16, 15), at(16, 16), { status: "cancelled" });
    const declinedByOther = timed("other", at(16, 15), at(16, 16), {
      attendees: [{ self: false, responseStatus: "declined" }],
    });

    assert.deepEqual(
      selectTodaysAgenda([declined, cancelled, declinedByOther], now).map((event) => event.id),
      ["other"],
    );
    assert.deepEqual(
      selectTodaysAgenda([declined, cancelled], now, { showDeclined: true }).map((event) => event.id),
      ["declined"],
    );
  });

  it("sorts timed events by start time", () => {
    const events = [timed("b", at(16, 17), at(16, 18)), timed("a", at(16, 15), at(16, 16))];
    assert.deepEqual(
      selectTodaysAgenda(events, now).map((event) => event.id),
      ["a", "b"],
    );
  });
});

describe("agenda item IDs", () => {
  it("are unique per calendar and per recurring instance", () => {
    const first = timed("series_20261216T150000Z", at(16, 15), at(16, 16));
    const second = timed("series_20261216T150000Z", at(16, 15), at(16, 16), { calendarId: "work" });
    assert.notEqual(getAgendaItemId(first), getAgendaItemId(second));
    assert.equal(getAgendaItemId(first), "primary/series_20261216T150000Z");
  });

  it("dedupe the same event listed from two calendars", () => {
    const a = timed("a", at(16, 15), at(16, 16), { iCalUID: "uid-1" });
    const b = timed("b", at(16, 15), at(16, 16), { iCalUID: "uid-1", calendarId: "work" });
    const c = timed("c", at(16, 17), at(16, 18), { iCalUID: "uid-2" });
    assert.deepEqual(
      dedupeAgendaEvents([a, b, c, a]).map((event) => event.id),
      ["a", "c"],
    );
  });
});

describe("meeting links and times", () => {
  it("prefers the video entry point and falls back to the Meet link", () => {
    assert.equal(
      getMeetingUrl({
        conferenceData: {
          entryPoints: [
            { entryPointType: "phone", uri: "tel:+1" },
            { entryPointType: "video", uri: "https://meet.google.com/abc" },
          ],
        },
      }),
      "https://meet.google.com/abc",
    );
    assert.equal(getMeetingUrl({ hangoutLink: "https://meet.google.com/xyz" }), "https://meet.google.com/xyz");
    assert.equal(
      getMeetingUrl({ conferenceData: { entryPoints: [{ entryPointType: "phone", uri: "tel:+1" }] } }),
      undefined,
    );
    assert.equal(getMeetingUrl({}), undefined);
  });

  it("formats all-day and timed events", () => {
    assert.equal(formatAgendaTime({ start: { date: "2026-12-16" } }, "en-GB"), "All day");
    const event = timed("a", at(16, 9, 5), at(16, 10, 30));
    assert.equal(formatAgendaTime(event, "en-GB"), "09:05 – 10:30");
  });

  it("detects events happening now", () => {
    assert.equal(isHappeningNow(timed("a", at(16, 13, 30), at(16, 14, 30)), now), true);
    assert.equal(isHappeningNow(timed("b", at(16, 15), at(16, 16)), now), false);
    assert.equal(isHappeningNow({ start: { date: "2026-12-16" }, end: { date: "2026-12-17" } }, now), false);
  });
});
