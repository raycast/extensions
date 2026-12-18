import { describe, expect, it } from "vitest";

import { formatFullDate, formatRelativeDay, formatTime, readClock, relativeDay } from "./time";

const SYDNEY = "Australia/Sydney";

function plainSpaces(text: string) {
  return text.replace(/\s/g, " ");
}

describe("relativeDay", () => {
  it("is 0 when both places share a calendar date", () => {
    expect(relativeDay(new Date("2026-12-18T05:00:00Z"), "Asia/Tokyo", SYDNEY)).toBe(0);
  });

  it("is -1 when the Clock is still on the previous date", () => {
    expect(relativeDay(new Date("2026-12-18T05:00:00Z"), "America/Los_Angeles", SYDNEY)).toBe(-1);
  });

  it("is 1 once the Clock has passed midnight but local time hasn't", () => {
    expect(relativeDay(new Date("2026-12-18T12:30:00Z"), "Pacific/Auckland", SYDNEY)).toBe(1);
  });

  it("can be 2 across the widest gap between time zones", () => {
    expect(relativeDay(new Date("2026-12-18T10:30:00Z"), "Pacific/Kiritimati", "Pacific/Pago_Pago")).toBe(2);
  });

  it("crosses month and year boundaries", () => {
    expect(relativeDay(new Date("2026-12-31T20:00:00Z"), "Asia/Tokyo", "Europe/London")).toBe(1);
  });
});

describe("formatRelativeDay", () => {
  it.each([
    [0, "Today"],
    [1, "Tomorrow"],
    [-1, "Yesterday"],
    [2, "In 2 days"],
  ])("formats %i as %s", (days, expected) => {
    expect(formatRelativeDay(days, "en-AU")).toBe(expected);
  });
});

describe("formatTime", () => {
  const afternoon = new Date("2026-12-18T05:14:00Z");

  it("uses a 12-hour clock", () => {
    expect(plainSpaces(formatTime(afternoon, SYDNEY, "h12", "en-AU"))).toBe("4:14 pm");
  });

  it("uses a 24-hour clock", () => {
    expect(formatTime(afternoon, SYDNEY, "h23", "en-AU")).toBe("16:14");
  });

  it("follows Sydney's daylight saving start", () => {
    expect(formatTime(new Date("2026-10-03T15:59:00Z"), SYDNEY, "h23", "en-AU")).toBe("01:59");
    expect(formatTime(new Date("2026-10-03T16:00:00Z"), SYDNEY, "h23", "en-AU")).toBe("03:00");
  });

  it("follows New York's daylight saving start", () => {
    expect(formatTime(new Date("2026-03-08T06:59:00Z"), "America/New_York", "h23", "en-AU")).toBe("01:59");
    expect(formatTime(new Date("2026-03-08T07:00:00Z"), "America/New_York", "h23", "en-AU")).toBe("03:00");
  });
});

describe("readClock", () => {
  it("describes a Clock as seen from the local time zone", () => {
    const reading = readClock(new Date("2026-12-18T05:14:00Z"), "America/Los_Angeles", SYDNEY, "h23", "en-AU");
    expect(reading).toEqual({ relativeDay: "Yesterday", time: "21:14", fullDate: "Thursday 17 December" });
  });
});

describe("formatFullDate", () => {
  it("shows the Clock's own date", () => {
    expect(formatFullDate(new Date("2026-12-18T12:30:00Z"), "Pacific/Auckland", "en-AU")).toBe("Saturday 19 December");
  });
});
