import * as assert from "node:assert";
import { afterEach, describe, it, mock } from "node:test";

import {
  displayDueDate,
  formatReminderTime,
  isBeforeToday,
  isDayFirst,
  parseChronoDate,
  parseReminderDueDate,
  truncate,
} from "../src/helpers";

describe("parseReminderDueDate", () => {
  it("parses all-day date string (YYYY-MM-DD) as local date without UTC offset shifting", () => {
    const parsed = parseReminderDueDate("2026-09-25");
    assert.ok(parsed instanceof Date);
    assert.strictEqual(parsed.getFullYear(), 2026);
    assert.strictEqual(parsed.getMonth(), 8); // 0-indexed September
    assert.strictEqual(parsed.getDate(), 25);
  });

  it("parses full ISO date string", () => {
    const parsed = parseReminderDueDate("2026-09-25T14:30:00.000Z");
    assert.ok(parsed instanceof Date);
    assert.strictEqual(parsed.getTime(), new Date("2026-09-25T14:30:00.000Z").getTime());
  });

  it("returns null for null, undefined, or empty string", () => {
    assert.strictEqual(parseReminderDueDate(null), null);
    assert.strictEqual(parseReminderDueDate(undefined), null);
    assert.strictEqual(parseReminderDueDate(""), null);
  });

  it("returns null for invalid date string", () => {
    assert.strictEqual(parseReminderDueDate("invalid-date"), null);
  });
});

describe("formatReminderTime", () => {
  it("returns empty string for all-day dates (YYYY-MM-DD)", () => {
    assert.strictEqual(formatReminderTime({ dueDate: "2026-09-02" }), "");
    assert.strictEqual(formatReminderTime({ dueDate: "2024-01-01" }), "");
  });

  it("returns formatted locale time for valid timed dates", () => {
    const dueDate = "2026-09-02T14:30:00.000Z";
    const expected = new Intl.DateTimeFormat(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(dueDate));
    assert.strictEqual(formatReminderTime({ dueDate }), expected);
  });

  it("returns empty string for malformed dates", () => {
    assert.strictEqual(formatReminderTime({ dueDate: "invalid-date-string" }), "");
    assert.strictEqual(formatReminderTime({ dueDate: "not-a-date" }), "");
  });

  it("returns empty string when dueDate is missing, null, or undefined", () => {
    assert.strictEqual(formatReminderTime({ dueDate: null }), "");
    assert.strictEqual(formatReminderTime({ dueDate: "" }), "");
    assert.strictEqual(formatReminderTime({}), "");
    assert.strictEqual(formatReminderTime(null), "");
    assert.strictEqual(formatReminderTime(undefined), "");
  });
});

describe("truncate", () => {
  it("does not truncate strings shorter than maxLength", () => {
    assert.strictEqual(truncate("Short string", 20), "Short string");
  });

  it("truncates ASCII strings and appends ellipsis", () => {
    assert.strictEqual(truncate("1234567890", 5), "12345…");
  });

  it("does not split multi-byte Unicode characters / emoji", () => {
    const emojiStr = "🚀🔥✨🎉❤️👍";
    assert.strictEqual(truncate(emojiStr, 3), "🚀🔥✨…");
  });
});

describe("isDayFirst and parseChronoDate", () => {
  it("returns true only for dmy preference", () => {
    assert.strictEqual(isDayFirst("dmy"), true);
    assert.strictEqual(isDayFirst("mdy"), false);
    assert.strictEqual(isDayFirst(undefined), false);
  });

  it("parses ambiguous numeric dates according to preference", () => {
    const dmy = parseChronoDate("1/11", "dmy");
    assert.ok(dmy && dmy.length > 0);
    assert.strictEqual(dmy[0].start.get("month"), 11);
    assert.strictEqual(dmy[0].start.get("day"), 1);

    const mdy = parseChronoDate("1/11", "mdy");
    assert.ok(mdy && mdy.length > 0);
    assert.strictEqual(mdy[0].start.get("month"), 1);
    assert.strictEqual(mdy[0].start.get("day"), 11);
  });
});

const originalTZ = process.env.TZ;

function at(timeZone: string, now: string) {
  process.env.TZ = timeZone;
  mock.timers.enable({ apis: ["Date"], now: new Date(now) });
}

function restoreClock() {
  mock.timers.reset();
  if (originalTZ === undefined) {
    delete process.env.TZ;
  } else {
    process.env.TZ = originalTZ;
  }
}

describe("isBeforeToday", () => {
  afterEach(restoreClock);

  it("counts a reminder from yesterday evening as before today west of UTC", () => {
    // 10:00 on Dec 5 in Los Angeles; due at 18:00 on Dec 4, which is already Dec 5 in UTC.
    at("America/Los_Angeles", "2026-12-05T18:00:00Z");
    assert.strictEqual(isBeforeToday("2026-12-05T02:00:00.000Z"), true);
    assert.strictEqual(isBeforeToday("2026-12-04"), true);
    assert.strictEqual(isBeforeToday("2026-12-05"), false);
  });

  it("doesn't count a reminder from earlier today as before today east of UTC", () => {
    // 12:00 on Dec 5 in Kolkata; due at 03:00 the same day, which is still Dec 4 in UTC.
    at("Asia/Kolkata", "2026-12-05T06:30:00Z");
    assert.strictEqual(isBeforeToday("2026-12-04T21:30:00.000Z"), false);
    assert.strictEqual(isBeforeToday("2026-12-04"), true);
    assert.strictEqual(isBeforeToday("2026-12-05"), false);
  });
});

describe("displayDueDate", () => {
  afterEach(restoreClock);

  it("shows the local day of an evening reminder west of UTC", () => {
    // 12:00 on Tuesday Dec 29 in New York; 20:00 there is already the next day in UTC.
    at("America/New_York", "2026-12-29T17:00:00Z");
    assert.strictEqual(displayDueDate("2027-01-02T01:00:00.000Z"), "Friday");
    assert.strictEqual(displayDueDate("2026-12-29T01:00:00.000Z"), "Monday");
    assert.strictEqual(displayDueDate("2027-01-29T01:00:00.000Z"), "28 January 2027");
  });

  it("shows the local day of an early morning reminder east of UTC", () => {
    // 11:30 on Tuesday Dec 29 in Kolkata; 03:00 there is still the day before in UTC.
    at("Asia/Kolkata", "2026-12-29T06:00:00Z");
    assert.strictEqual(displayDueDate("2026-12-31T21:30:00.000Z"), "Friday");
  });

  it("shows the date instead of a weekday once a reminder is a week or more overdue", () => {
    at("America/New_York", "2026-12-29T17:00:00Z");
    assert.strictEqual(displayDueDate("2026-12-23"), "Wednesday");
    assert.strictEqual(displayDueDate("2026-12-22"), "22 December");
    assert.strictEqual(displayDueDate("2025-11-24"), "24 November 2025");
  });

  it("shows a weekday for upcoming all-day reminders within a week and the date after that", () => {
    at("America/New_York", "2026-12-29T17:00:00Z");
    assert.strictEqual(displayDueDate("2026-12-29"), "Today");
    assert.strictEqual(displayDueDate("2026-12-30"), "Tomorrow");
    assert.strictEqual(displayDueDate("2027-01-04"), "Monday");
    assert.strictEqual(displayDueDate("2027-01-05"), "05 January 2027");
  });

  it("shows the year for January 1 west of UTC", () => {
    at("America/New_York", "2026-12-25T17:00:00Z");
    assert.strictEqual(displayDueDate("2027-01-01"), "01 January 2027");
  });
});
