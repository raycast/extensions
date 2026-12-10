import { describe, expect, it } from "vitest";
import { daysAgo, formatAgo, formatDueIn, hoursAgo, startOfLocalDay } from "@src/lib/widgets/time";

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
