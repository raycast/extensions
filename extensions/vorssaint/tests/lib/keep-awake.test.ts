import { describe, expect, it } from "vitest";
import {
  describeSession,
  readKeepAwakeSession,
  sameSession,
} from "../../src/lib/keep-awake";

// 2026-12-21T12:00:00Z is 819,547,200 seconds after the Cocoa reference date.
const NOW = new Date("2026-12-21T12:00:00Z");
const NOW_COCOA = 819_547_200;

describe("readKeepAwakeSession", () => {
  it("reads no session when nothing is recorded", () => {
    expect(readKeepAwakeSession({}, NOW)).toEqual({ active: false });
  });

  it("converts the end from the Cocoa epoch", () => {
    const session = readKeepAwakeSession(
      { keepAwakeSessionEnd: { end: NOW_COCOA + 3600, minutes: 60 } },
      NOW,
    );
    expect(session).toEqual({
      active: true,
      end: new Date("2026-12-21T13:00:00Z"),
    });
  });

  it("reads an end of 0 as a session with no limit", () => {
    expect(readKeepAwakeSession({ keepAwakeSessionEnd: { end: 0 } }, NOW)).toEqual(
      { active: true },
    );
  });

  it("ignores a session whose end has passed", () => {
    expect(
      readKeepAwakeSession({ keepAwakeSessionEnd: { end: NOW_COCOA - 1 } }, NOW),
    ).toEqual({ active: false });
  });

  it.each([
    ["a number", 12],
    ["a string", "soon"],
    ["an array", [1]],
    ["a record without end", { minutes: 60 }],
    ["a text end", { end: "0" }],
    ["a negative end", { end: -5 }],
    ["an infinite end", { end: Number.POSITIVE_INFINITY }],
  ])("ignores %s", (_label, value) => {
    expect(readKeepAwakeSession({ keepAwakeSessionEnd: value }, NOW)).toEqual({
      active: false,
    });
  });
});

describe("sameSession", () => {
  const end = new Date("2026-12-21T13:00:00Z");

  it("compares state and end time", () => {
    expect(sameSession({ active: false }, { active: false })).toBe(true);
    expect(sameSession({ active: true }, { active: true })).toBe(true);
    expect(sameSession({ active: true, end }, { active: true, end: new Date(end) })).toBe(true);
    expect(sameSession({ active: false }, { active: true })).toBe(false);
    expect(sameSession({ active: true }, { active: true, end })).toBe(false);
    expect(
      sameSession({ active: true, end }, { active: true, end: new Date(end.getTime() + 1000) }),
    ).toBe(false);
  });
});

describe("describeSession", () => {
  it("names the state", () => {
    expect(describeSession({ active: false })).toBe("Keep Awake Off");
    expect(describeSession({ active: true })).toBe("Keep Awake On");
    expect(describeSession({ active: true, end: new Date(2026, 11, 21, 15, 30) })).toBe(
      "Keep Awake On Until 3:30 PM",
    );
  });
});
