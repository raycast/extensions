import { describe, it, expect } from "vitest";
import {
  checkMinutes,
  elapsedSeconds,
  formatDuration,
  formatElapsed,
  liveTrackedSeconds,
  parseDuration,
  parseSubtasks,
  replyText,
} from "./time";

describe("parseDuration", () => {
  it("parses a bare number as minutes", () => {
    expect(parseDuration("90")).toBe(90);
  });
  it("parses h:mm", () => {
    expect(parseDuration("1:15")).toBe(75);
    expect(parseDuration("0:45")).toBe(45);
  });
  it("parses hour units", () => {
    expect(parseDuration("1hr")).toBe(60);
    expect(parseDuration("2 hours")).toBe(120);
    expect(parseDuration("1.5h")).toBe(90);
  });
  it("parses minute units", () => {
    expect(parseDuration("30m")).toBe(30);
    expect(parseDuration("45 minutes")).toBe(45);
  });
  it("parses combined hours and minutes", () => {
    expect(parseDuration("1h 30m")).toBe(90);
    expect(parseDuration("1hr30min")).toBe(90);
  });
  it("parses Sunsama MCP duration strings", () => {
    expect(parseDuration("1 hours and 55 minutes")).toBe(115);
    expect(parseDuration("12 hours and 7 minutes")).toBe(727);
    expect(parseDuration("0 minutes")).toBe(0);
    expect(parseDuration("2 hours")).toBe(120);
  });
  it("returns null for empty or unrecognized input", () => {
    expect(parseDuration("")).toBeNull();
    expect(parseDuration("soon")).toBeNull();
  });
  it("accepts either order and a comma", () => {
    expect(parseDuration("30m 1h")).toBe(90);
    expect(parseDuration("1 hour, 30 mins")).toBe(90);
  });
  it("refuses negative and partly understood input", () => {
    for (const input of [
      "-30m",
      "-30",
      ".5h",
      "1h -30m",
      "about 30m",
      "30m later",
      "1h 30",
      "1h 2h",
      "1.2.3h",
      "1.5",
      "0.4",
      "0.3m",
      "1.5m",
      "1h 0.5m",
      "1:5",
    ]) {
      expect(parseDuration(input), input).toBeNull();
    }
  });
});

describe("formatDuration", () => {
  it("formats minutes, hours, and both", () => {
    expect(formatDuration(45)).toBe("45m");
    expect(formatDuration(60)).toBe("1h");
    expect(formatDuration(90)).toBe("1h 30m");
  });
});

describe("formatElapsed", () => {
  it("always shows hours", () => {
    expect(formatElapsed(0)).toBe("0:00:00");
    expect(formatElapsed(65)).toBe("0:01:05");
    expect(formatElapsed(3661)).toBe("1:01:01");
  });

  it("clamps negatives to zero", () => {
    expect(formatElapsed(-10)).toBe("0:00:00");
  });
});

describe("parseSubtasks", () => {
  it("takes one subtask per non-empty line, trimmed", () => {
    expect(parseSubtasks("  one  \n\n two \n")).toEqual([
      { title: "one" },
      { title: "two" },
    ]);
  });

  it("returns nothing for blank input", () => {
    expect(parseSubtasks("   \n\n")).toEqual([]);
  });
});

describe("elapsedSeconds", () => {
  const now = Date.parse("2026-09-21T10:00:30Z");
  it("counts whole seconds since the start", () => {
    expect(elapsedSeconds("2026-09-21T10:00:00Z", now)).toBe(30);
  });
  it("is 0 without a start, for an unparsable start, or a future start", () => {
    expect(elapsedSeconds(undefined, now)).toBe(0);
    expect(elapsedSeconds("nope", now)).toBe(0);
    expect(elapsedSeconds("2026-09-21T10:01:00Z", now)).toBe(0);
  });
});

describe("liveTrackedSeconds", () => {
  const at = (iso: string) => Date.parse(iso);
  const now = at("2026-12-30T10:30:00Z");

  it("adds only the time since the total was read", () => {
    // Started at 10:00 and read at 10:20, so 20 minutes are already counted.
    const task = {
      trackedSeconds: 1200,
      trackedAt: at("2026-12-30T10:20:00Z"),
      timerStart: "2026-12-30T10:00:00Z",
    };
    expect(liveTrackedSeconds(task, now)).toBe(1800);
  });

  it("counts from the start when the timer began after the read", () => {
    const task = {
      trackedSeconds: 60,
      trackedAt: at("2026-12-30T10:00:00Z"),
      timerStart: "2026-12-30T10:29:00Z",
    };
    expect(liveTrackedSeconds(task, now)).toBe(120);
  });

  it("gives a shared timer its share", () => {
    const task = {
      trackedSeconds: 0,
      trackedAt: at("2026-12-30T10:20:00Z"),
      timerStart: "2026-12-30T10:00:00Z",
      timerShare: 2,
    };
    expect(liveTrackedSeconds(task, now)).toBe(300);
  });

  it("stays at the total without a known start", () => {
    expect(liveTrackedSeconds({ trackedSeconds: 90, trackedAt: 0 }, now)).toBe(
      90,
    );
  });
});

describe("checkMinutes", () => {
  it("accepts whole minutes in range", () => {
    expect(checkMinutes(0)).toBe(0);
    expect(checkMinutes(1440, 1, 1440)).toBe(1440);
  });

  it("rejects fractions, negatives, and out of range", () => {
    expect(() => checkMinutes(22.5)).toThrow("whole minutes");
    expect(() => checkMinutes(-5)).toThrow("0 or more");
    expect(() => checkMinutes(0, 1, 1440)).toThrow("1 to 1440");
  });
});

describe("replyText", () => {
  it("reads a plain or JSON reply", () => {
    expect(replyText("Saved 20 minutes")).toBe("Saved 20 minutes");
    expect(replyText('{"message":"Saved 20 minutes"}')).toBe(
      "Saved 20 minutes",
    );
  });

  it("is empty when there is nothing to read", () => {
    expect(replyText("")).toBeUndefined();
    expect(replyText('{"success":true}')).toBeUndefined();
    expect(replyText("null")).toBeUndefined();
  });
});
