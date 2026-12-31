import { describe, it, expect, vi } from "vitest";
import { formatAge, formatDate, parseApiDate } from "../utils/formatDate";

describe("formatDate", () => {
  it("formats a valid ISO date string", () => {
    const result = formatDate("2024-03-15T10:30:00Z");
    // Should contain day, month name, year, and time
    expect(result).toMatch(/15/);
    expect(result).toMatch(/2024/);
  });

  it("returns original string for invalid date", () => {
    expect(formatDate("not-a-date")).toBe("not-a-date");
  });

  it("returns original string for empty string", () => {
    // new Date("") is Invalid Date
    expect(formatDate("")).toBe("");
  });

  it("handles date-only strings", () => {
    const result = formatDate("2024-01-01");
    expect(result).toMatch(/2024/);
    expect(result).toMatch(/1/); // day
  });

  it("formats dates in Portuguese locale", () => {
    const result = formatDate("2024-06-15T14:00:00Z");
    // pt-PT puts the day first. The month name used to be the locale signal,
    // but the format is now numeric to fit Raycast's Published label, so
    // ordering is what distinguishes pt-PT from en-US (which gives 6/15/2024).
    expect(result).toMatch(/^15\/06\/2024, /);
  });
});

describe("parseApiDate", () => {
  it("trusts an explicit offset", () => {
    // /api/list/ultimas sends this form.
    expect(parseApiDate("2026-08-06T00:30:00+01:00")?.toISOString()).toBe(
      "2026-08-05T23:30:00.000Z",
    );
  });

  it("reads an offsetless summer timestamp as Lisbon, which is UTC+1", () => {
    // /api/list/opiniao and /api/content/news/{id} send this form for the
    // same instant. Without normalization it was read as machine-local, so
    // the two feeds disagreed anywhere but UTC+1.
    expect(parseApiDate("2026-08-06T00:30:00")?.toISOString()).toBe(
      "2026-08-05T23:30:00.000Z",
    );
  });

  it("reads an offsetless winter timestamp as Lisbon, which is UTC+0", () => {
    // Lisbon observes DST, so a fixed offset would be wrong half the year.
    expect(parseApiDate("2026-01-15T12:00:00")?.toISOString()).toBe(
      "2026-01-15T12:00:00.000Z",
    );
  });

  it("returns null for unparseable input", () => {
    expect(parseApiDate("not-a-date")).toBeNull();
    expect(parseApiDate("")).toBeNull();
  });

  it("recognizes an offset written without a colon", () => {
    // The offset regex makes the colon optional; requiring it would send
    // "+0100" down the append-Z path and produce null.
    expect(parseApiDate("2026-08-06T00:30:00+0100")?.toISOString()).toBe(
      "2026-08-05T23:30:00.000Z",
    );
  });

  it("trims surrounding whitespace before parsing", () => {
    expect(parseApiDate("  2026-08-06T00:30:00Z  ")?.toISOString()).toBe(
      "2026-08-06T00:30:00.000Z",
    );
  });

  it("returns null for a missing value instead of throwing", () => {
    expect(parseApiDate(undefined as unknown as string)).toBeNull();
    expect(parseApiDate(null as unknown as string)).toBeNull();
  });
});

describe("formatDate error handling", () => {
  it("logs and returns the input when given a non-string", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(formatDate(123 as unknown as string)).toBe(123);
      expect(spy).toHaveBeenCalledWith(
        "Error formatting date:",
        expect.any(TypeError),
      );
    } finally {
      spy.mockRestore();
    }
  });
});

describe("formatDate output shape", () => {
  it("stays short enough for the Published label", () => {
    // The long Portuguese form was 28 chars and Raycast elided its middle,
    // rendering the year as "agosto...26". Keep this under 20.
    const formatted = formatDate("2026-08-04T18:30:03+01:00");
    expect(formatted.length).toBeLessThan(20);
    expect(formatted).toMatch(/^\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}$/);
  });

  it("still renders in the reader's timezone", () => {
    // Same instant, both API shapes, must format identically.
    expect(formatDate("2026-08-04T18:30:03+01:00")).toBe(
      formatDate("2026-08-04T18:30:03"),
    );
  });
});

describe("formatAge", () => {
  // Local-time dates, so the dd/MM case does not depend on the machine's zone.
  const now = new Date(2026, 11, 11, 12, 0);

  it("shows minutes under an hour", () => {
    expect(formatAge(new Date(2026, 11, 11, 11, 1), now)).toBe("59m");
  });

  it("switches to hours at 60 minutes", () => {
    expect(formatAge(new Date(2026, 11, 11, 11, 0), now)).toBe("1h");
    expect(formatAge(new Date(2026, 11, 10, 12, 1), now)).toBe("23h");
  });

  it("switches to days at 24 hours", () => {
    expect(formatAge(new Date(2026, 11, 10, 12, 0), now)).toBe("1d");
    expect(formatAge(new Date(2026, 11, 4, 12, 1), now)).toBe("6d");
  });

  it("shows the date from 7 days on, never a large day count", () => {
    expect(formatAge(new Date(2026, 11, 4, 12, 0), now)).toBe("04/12");
    expect(formatAge(new Date(2026, 0, 1, 0, 0), now)).toBe("01/01");
  });

  it("adds the year when the date is from another year", () => {
    expect(formatAge(new Date(2023, 11, 5, 7, 1), now)).toBe("05/12/23");
    expect(formatAge(new Date(2025, 11, 31, 23, 59), now)).toBe("31/12/25");
  });

  it("still counts days across New Year", () => {
    const january = new Date(2027, 0, 2, 12, 0);
    expect(formatAge(new Date(2026, 11, 30, 12, 0), january)).toBe("3d");
  });

  it("clamps a future timestamp to 0m", () => {
    expect(formatAge(new Date(2026, 11, 11, 12, 5), now)).toBe("0m");
  });
});
