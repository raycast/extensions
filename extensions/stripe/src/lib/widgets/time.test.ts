import { describe, expect, it } from "vitest";
import {
  daysAgo,
  formatAgo,
  formatDueIn,
  hoursAgo,
  parseWidgetPeriod,
  startOfLocalDay,
  startOfPeriod,
  startOfPreviousPeriod,
} from "@src/lib/widgets/time";

const utc = (iso: string) => Date.parse(iso);
const seconds = (iso: string) => Math.floor(utc(iso) / 1000);

describe("startOfLocalDay", () => {
  it("returns local midnight in unix seconds", () => {
    // 10 Dec 2026 09:30 UTC is 10:30 in Zurich (CET, UTC+1): the day started at 9 Dec 23:00 UTC.
    expect(startOfLocalDay(new Date(utc("2026-12-10T09:30:00Z")), "Europe/Zurich")).toBe(
      seconds("2026-12-09T23:00:00Z"),
    );
    expect(startOfLocalDay(utc("2026-12-10T09:30:00Z"), "UTC")).toBe(seconds("2026-12-10T00:00:00Z"));
  });

  it("uses the local date, not the UTC date", () => {
    // 10 Dec 02:00 UTC is still 9 Dec 21:00 in New York.
    expect(startOfLocalDay(utc("2026-12-10T02:00:00Z"), "America/New_York")).toBe(seconds("2026-12-09T05:00:00Z"));
    // 9 Dec 20:00 UTC is already 10 Dec in Tokyo.
    expect(startOfLocalDay(utc("2026-12-09T20:00:00Z"), "Asia/Tokyo")).toBe(seconds("2026-12-09T15:00:00Z"));
  });

  it("takes the offset at midnight on the day DST starts", () => {
    // 29 Mar 2026: Zurich switches CET→CEST at 02:00. Midnight was still CET (UTC+1).
    expect(startOfLocalDay(utc("2026-03-29T20:00:00Z"), "Europe/Zurich")).toBe(seconds("2026-03-28T23:00:00Z"));
    // 8 Mar 2026: New York switches EST→EDT at 02:00. Midnight was EST (UTC-5).
    expect(startOfLocalDay(utc("2026-03-08T18:00:00Z"), "America/New_York")).toBe(seconds("2026-03-08T05:00:00Z"));
  });

  it("takes the offset at midnight on the day DST ends", () => {
    // 25 Oct 2026: Zurich switches CEST→CET at 03:00. Midnight was CEST (UTC+2).
    expect(startOfLocalDay(utc("2026-10-25T20:00:00Z"), "Europe/Zurich")).toBe(seconds("2026-10-24T22:00:00Z"));
    // 1 Nov 2026 in New York: midnight was EDT (UTC-4).
    expect(startOfLocalDay(utc("2026-11-01T15:00:00Z"), "America/New_York")).toBe(seconds("2026-11-01T04:00:00Z"));
  });

  it("is the first instant of the day where DST skips midnight", () => {
    // Santiago springs forward at 24:00 on the first Saturday of September: 6 Sep 2026 starts at 01:00 local.
    const now = utc("2026-09-06T15:00:00Z");
    const start = startOfLocalDay(now, "America/Santiago");
    const day = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(ms);
    expect(day(start * 1000)).toBe("2026-09-06");
    expect(day(start * 1000 - 1000)).toBe("2026-09-05");
  });

  it("is never after now, and a day is at most 25 hours before now", () => {
    for (const zone of ["Europe/Zurich", "America/Los_Angeles", "Asia/Kolkata", "Pacific/Chatham", "UTC"]) {
      for (let h = 0; h < 48; h += 5) {
        const now = utc("2026-03-28T00:00:00Z") + h * 3_600_000;
        const start = startOfLocalDay(now, zone);
        expect(start * 1000).toBeLessThanOrEqual(now);
        expect(now - start * 1000).toBeLessThan(25 * 3_600_000);
      }
    }
  });
});

describe("startOfPeriod", () => {
  const zurich = "Europe/Zurich";

  it("is local midnight for today", () => {
    expect(startOfPeriod(utc("2026-12-10T09:30:00Z"), "today", zurich)).toBe(seconds("2026-12-09T23:00:00Z"));
  });

  it("starts the week on Monday 00:00 local time", () => {
    // Thu 10 Dec 2026, 10:30 CET.
    expect(startOfPeriod(utc("2026-12-10T09:30:00Z"), "week", zurich)).toBe(seconds("2026-12-06T23:00:00Z"));
    // Monday itself, just after midnight: the week starts that Monday.
    expect(startOfPeriod(utc("2026-12-06T23:00:00Z"), "week", zurich)).toBe(seconds("2026-12-06T23:00:00Z"));
    // One second before: still Sunday, the week before.
    expect(startOfPeriod(utc("2026-12-06T22:59:59Z"), "week", zurich)).toBe(seconds("2026-11-29T23:00:00Z"));
  });

  it("puts Sunday in the week that started the Monday before", () => {
    // Sun 13 Dec 2026, 23:30 CET.
    expect(startOfPeriod(utc("2026-12-13T22:30:00Z"), "week", zurich)).toBe(seconds("2026-12-06T23:00:00Z"));
    // In UTC it is still Sunday 13 Dec 22:30, but in Tokyo it is Monday 14 Dec 07:30: a new week.
    expect(startOfPeriod(utc("2026-12-13T22:30:00Z"), "week", "Asia/Tokyo")).toBe(seconds("2026-12-13T15:00:00Z"));
  });

  it("starts the month on the 1st 00:00 local time", () => {
    expect(startOfPeriod(utc("2026-12-10T09:30:00Z"), "month", zurich)).toBe(seconds("2026-11-30T23:00:00Z"));
    // The 1st itself, just after midnight; and the last instant of the month before.
    expect(startOfPeriod(utc("2026-11-30T23:00:00Z"), "month", zurich)).toBe(seconds("2026-11-30T23:00:00Z"));
    expect(startOfPeriod(utc("2026-11-30T22:59:59Z"), "month", zurich)).toBe(seconds("2026-10-31T23:00:00Z"));
  });

  it("takes the offset at the week's start in a week that changes to summer time", () => {
    // Zurich springs forward Sun 29 Mar 2026. The week started Mon 23 Mar in CET (UTC+1).
    expect(startOfPeriod(utc("2026-03-29T20:00:00Z"), "week", zurich)).toBe(seconds("2026-03-22T23:00:00Z"));
    // The next week starts Mon 30 Mar in CEST (UTC+2).
    expect(startOfPeriod(utc("2026-03-31T08:00:00Z"), "week", zurich)).toBe(seconds("2026-03-29T22:00:00Z"));
  });

  it("takes the offset at the week's start in a week that changes to winter time", () => {
    // Zurich falls back Sun 25 Oct 2026. The week started Mon 19 Oct in CEST (UTC+2).
    expect(startOfPeriod(utc("2026-10-25T20:00:00Z"), "week", zurich)).toBe(seconds("2026-10-18T22:00:00Z"));
    // New York falls back Sun 1 Nov 2026: the week started Mon 26 Oct in EDT (UTC-4).
    expect(startOfPeriod(utc("2026-11-01T20:00:00Z"), "week", "America/New_York")).toBe(
      seconds("2026-10-26T04:00:00Z"),
    );
  });

  it("takes the offset at the 1st in a month that changes offset", () => {
    // 31 Mar 2026 22:00 CEST: March started in CET (UTC+1).
    expect(startOfPeriod(utc("2026-03-31T20:00:00Z"), "month", zurich)).toBe(seconds("2026-02-28T23:00:00Z"));
    // November in New York: 1 Nov started in EDT (UTC-4), although now is EST.
    expect(startOfPeriod(utc("2026-11-20T15:00:00Z"), "month", "America/New_York")).toBe(
      seconds("2026-11-01T04:00:00Z"),
    );
  });

  it("starts a month at its real midnight when the 1st is the day DST changes", () => {
    // New York falls back at 02:00 on Sun 1 Nov 2026: midnight that day was still EDT (UTC-4).
    expect(startOfPeriod(utc("2026-11-01T12:00:00Z"), "month", "America/New_York")).toBe(
      seconds("2026-11-01T04:00:00Z"),
    );
    // Sydney springs forward at 02:00 on Sun 1 Oct 2028: midnight was AEST (UTC+10), later in the month it is AEDT.
    expect(startOfPeriod(utc("2028-10-15T03:00:00Z"), "month", "Australia/Sydney")).toBe(
      seconds("2028-09-30T14:00:00Z"),
    );
  });

  it("crosses the year boundary", () => {
    // Fri 1 Jan 2027, 11:00 CET: the week started Mon 28 Dec 2026, the month on 1 Jan 2027.
    const newYear = utc("2027-01-01T10:00:00Z");
    expect(startOfPeriod(newYear, "week", zurich)).toBe(seconds("2026-12-27T23:00:00Z"));
    expect(startOfPeriod(newYear, "month", zurich)).toBe(seconds("2026-12-31T23:00:00Z"));
    // 00:30 on 1 Jan in Zurich while UTC is still in December.
    expect(startOfPeriod(utc("2026-12-31T23:30:00Z"), "month", zurich)).toBe(seconds("2026-12-31T23:00:00Z"));
    expect(startOfPreviousPeriod(seconds("2026-12-31T23:00:00Z"), "month", zurich)).toBe(
      seconds("2026-11-30T23:00:00Z"),
    );
    expect(startOfPreviousPeriod(seconds("2026-12-27T23:00:00Z"), "week", zurich)).toBe(
      seconds("2026-12-20T23:00:00Z"),
    );
  });

  it("is never after now, and starts on a Monday or a 1st at local midnight", () => {
    const parts = (ms: number, zone: string) =>
      Object.fromEntries(
        new Intl.DateTimeFormat("en-US", {
          timeZone: zone,
          weekday: "short",
          day: "numeric",
          hour: "numeric",
          minute: "numeric",
          hourCycle: "h23",
        })
          .formatToParts(ms)
          .map((p) => [p.type, p.value]),
      );
    for (const zone of ["Europe/Zurich", "America/New_York", "Australia/Sydney", "Asia/Kolkata", "UTC"]) {
      for (let d = 0; d < 400; d += 3) {
        const now = utc("2026-01-01T00:00:00Z") + d * 86_400_000 + 7 * 3_600_000;
        const week = startOfPeriod(now, "week", zone);
        const month = startOfPeriod(now, "month", zone);
        expect(week * 1000).toBeLessThanOrEqual(now);
        expect(month * 1000).toBeLessThanOrEqual(now);
        expect(now - week * 1000).toBeLessThan(7 * 86_400_000 + 3_600_000);
        expect(parts(week * 1000, zone)).toMatchObject({ weekday: "Mon", hour: "00", minute: "00" });
        expect(parts(month * 1000, zone)).toMatchObject({ day: "1", hour: "00", minute: "00" });
      }
    }
  });
});

describe("parseWidgetPeriod", () => {
  it("accepts the three periods and falls back to today", () => {
    expect(parseWidgetPeriod("week")).toBe("week");
    expect(parseWidgetPeriod("month")).toBe("month");
    expect(parseWidgetPeriod("today")).toBe("today");
    expect(parseWidgetPeriod(undefined)).toBe("today");
    expect(parseWidgetPeriod("year")).toBe("today");
  });
});

describe("relative times", () => {
  const now = utc("2026-12-10T09:30:00Z");

  it("formats dispute deadlines", () => {
    expect(formatDueIn(seconds("2026-12-13T10:00:00Z"), now)).toBe("due in 3d");
    expect(formatDueIn(seconds("2026-12-11T09:29:00Z"), now)).toBe("due in 23h");
    expect(formatDueIn(seconds("2026-12-10T09:50:00Z"), now)).toBe("due in 20m");
    expect(formatDueIn(seconds("2026-12-10T09:30:20Z"), now)).toBe("due in 1m");
    expect(formatDueIn(seconds("2026-12-10T09:30:00Z"), now)).toBe("overdue");
    expect(formatDueIn(seconds("2026-12-01T00:00:00Z"), now)).toBe("overdue");
  });

  it("formats how long ago", () => {
    expect(formatAgo(seconds("2026-12-07T09:30:00Z"), now)).toBe("3d ago");
    expect(formatAgo(seconds("2026-12-10T04:00:00Z"), now)).toBe("5h ago");
    expect(formatAgo(seconds("2026-12-10T09:10:00Z"), now)).toBe("20m ago");
    expect(formatAgo(seconds("2026-12-10T09:29:30Z"), now)).toBe("just now");
  });

  it("subtracts hours and days in seconds", () => {
    expect(hoursAgo(now, 24)).toBe(seconds("2026-12-09T09:30:00Z"));
    expect(daysAgo(now, 30)).toBe(seconds("2026-11-10T09:30:00Z"));
  });
});
