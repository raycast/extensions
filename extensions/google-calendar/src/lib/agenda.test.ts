import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  AgendaEvent,
  collectCalendarResults,
  createDeadline,
  loadWithinDeadline,
  withTimeout,
  dedupeAgendaEvents,
  formatAgendaTime,
  getAgendaItemId,
  getErrorStatus,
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
      ["multi-day", "all-day", "later"],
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

describe("ordering", () => {
  it("breaks ties on start time by end time, then title, then ID", () => {
    const events = [
      timed("z-long", at(16, 15), at(16, 17), { summary: "Same" }),
      timed("b", at(16, 15), at(16, 16), { summary: "Same" }),
      timed("a", at(16, 15), at(16, 16), { summary: "Same" }),
      timed("c", at(16, 15), at(16, 16), { summary: "Alpha" }),
    ];
    const expected = ["c", "a", "b", "z-long"];
    assert.deepEqual(
      selectTodaysAgenda(events, now).map((event) => event.id),
      expected,
    );
    assert.deepEqual(
      selectTodaysAgenda([...events].reverse(), now).map((event) => event.id),
      expected,
    );
  });

  it("orders all-day events deterministically", () => {
    const allDay = (id: string, summary: string): AgendaEvent => ({
      id,
      calendarId: "primary",
      summary,
      start: { date: "2026-12-16" },
      end: { date: "2026-12-17" },
    });
    assert.deepEqual(
      selectTodaysAgenda([allDay("2", "Holiday"), allDay("1", "Birthday")], now).map((event) => event.id),
      ["1", "2"],
    );
  });
});

describe("collectCalendarResults", () => {
  const rejected = (reason: unknown): PromiseRejectedResult => ({ status: "rejected", reason });

  it("skips calendars that no longer exist", () => {
    const results: PromiseSettledResult<number[]>[] = [
      { status: "fulfilled", value: [1, 2] },
      rejected({ response: { status: 404 } }),
    ];
    assert.deepEqual(collectCalendarResults(results), [1, 2]);
  });

  it("throws other failures even when another calendar loaded", () => {
    const failure = { response: { status: 500 } };
    assert.throws(
      () => collectCalendarResults([{ status: "fulfilled", value: [1] }, rejected(failure)]),
      (error) => error === failure,
    );
    const network = new Error("socket hang up");
    assert.throws(
      () => collectCalendarResults([rejected(network)]),
      (error) => error === network,
    );
  });

  it("reads the status of Google API errors", () => {
    assert.equal(getErrorStatus({ response: { status: 401 } }), 401);
    assert.equal(getErrorStatus({ code: 403 }), 403);
    assert.equal(getErrorStatus({ code: "ECONNRESET" }), undefined);
    assert.equal(getErrorStatus(undefined), undefined);
  });
});

describe("createDeadline", () => {
  it("shares one budget across requests and fails once it runs out", () => {
    let clock = 1000;
    const deadline = createDeadline(500, () => clock);
    assert.equal(deadline.remaining(), 500);
    clock += 300;
    assert.equal(deadline.remaining(), 200);
    clock += 200;
    assert.throws(() => deadline.remaining(), /timed out/);
  });
});

describe("shared deadline for token refresh and calendar requests", () => {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it("starts the deadline before the token is read, so a refresh uses up part of the same budget", async () => {
    let clock = 0;
    const deadline = createDeadline(20_000, () => clock);
    let refreshBudget = 0;
    let calendarBudget = 0;

    const agenda = await loadWithinDeadline(
      deadline,
      async (timeoutMs) => {
        refreshBudget = timeoutMs;
        clock += 9_000; // an expired token takes 9 seconds to refresh
        return "token";
      },
      async (token, shared) => {
        calendarBudget = shared.remaining();
        return token;
      },
    );

    assert.equal(agenda, "token");
    assert.equal(refreshBudget, 20_000);
    assert.equal(calendarBudget, 11_000);
  });

  it("fails with a timeout when refreshing the token uses up the whole deadline", async () => {
    let clock = 0;
    const deadline = createDeadline(20_000, () => clock);
    let loaded = false;

    await assert.rejects(
      loadWithinDeadline(
        deadline,
        async () => {
          clock += 20_000;
          return "token";
        },
        async () => {
          loaded = true;
          return "agenda";
        },
      ),
      /timed out/,
    );
    assert.equal(loaded, false);
  });

  it("stops waiting for a token refresh that never finishes", async () => {
    const deadline = createDeadline(40);
    const started = Date.now();
    let loaded = false;

    await assert.rejects(
      loadWithinDeadline(
        deadline,
        () => new Promise<string>(() => {}),
        async () => {
          loaded = true;
          return "agenda";
        },
      ),
      /timed out/,
    );
    assert.equal(loaded, false);
    assert.ok(Date.now() - started < 2_000);
  });

  it("returns null without loading when the user has to sign in", async () => {
    const deadline = createDeadline(20_000);
    let loaded = false;
    const agenda = await loadWithinDeadline(
      deadline,
      async () => undefined,
      async () => {
        loaded = true;
        return "agenda";
      },
    );
    assert.equal(agenda, null);
    assert.equal(loaded, false);
  });

  it("passes a token lookup failure through unchanged", async () => {
    const deadline = createDeadline(20_000);
    const failure = new Error("Could not refresh Google credentials.");
    await assert.rejects(
      loadWithinDeadline(
        deadline,
        async () => {
          throw failure;
        },
        async () => "agenda",
      ),
      (error) => error === failure,
    );
  });

  it("lets a slow calendar request fail within the time the refresh left", async () => {
    let clock = 0;
    const deadline = createDeadline(20_000, () => clock);
    await assert.rejects(
      loadWithinDeadline(
        deadline,
        async () => {
          clock += 9_500;
          return "token";
        },
        async (_token, shared) => {
          clock += 10_500; // the calendar request runs past the 20-second deadline
          shared.remaining();
          return "agenda";
        },
      ),
      /timed out/,
    );
  });

  it("withTimeout resolves when the promise settles in time", async () => {
    assert.equal(await withTimeout(Promise.resolve(42), 1_000), 42);
    await sleep(0);
  });
});
