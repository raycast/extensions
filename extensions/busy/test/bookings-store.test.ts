import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  type BookingsFile,
  type OfficeBookings,
  allOfficesFresh,
  detectOthersHidden,
  localDate,
  nextDay,
  officeBookingsStale,
  parseEntries,
  parsePlanner,
  parseProjects,
  putOffice,
  readBookings,
  writeBookings,
} from "../src/lib/bookings-store.ts";

function tempFile(): string {
  return join(mkdtempSync(join(tmpdir(), "busy-bookings-")), "busy-bookings.json");
}

function office(extra: Partial<OfficeBookings> = {}): OfficeBookings {
  return {
    fetchedAt: "2026-12-12T08:00:00Z",
    othersHidden: false,
    entries: [
      { id: "1", userId: "7", start: "2026-12-12T08:00:00.000Z", stop: "2026-12-12T10:00:00.000Z", minutes: 120 },
    ],
    mine: [],
    capacity: {
      "7": { capacityHours: 7.5, bookedHours: 2, onLeave: false, dayStart: "09:00:00", dayLengthHours: 7.5 },
    },
    projects: { "11": "Website" },
    ...extra,
  };
}

const sample: BookingsFile = {
  date: "2026-12-12",
  fetchedAt: "2026-12-12T08:00:00Z",
  offices: { "2263": office() },
};

test("localDate: formats the local calendar date", () => {
  assert.equal(localDate(new Date(2026, 0, 5, 23, 30)), "2026-01-05");
});

test("nextDay: crosses month and year ends", () => {
  assert.equal(nextDay("2026-12-12"), "2026-12-13");
  assert.equal(nextDay("2026-02-28"), "2026-03-01");
  assert.equal(nextDay("2026-12-31"), "2027-01-01");
});

test("writeBookings and readBookings round-trip", () => {
  const file = tempFile();
  writeBookings(file, sample);
  assert.deepEqual(readBookings(file, "2026-12-12"), sample);
  assert.deepEqual(readdirSync(join(file, "..")), ["busy-bookings.json"], "no temp file left behind");
});

test("readBookings ignores other dates", () => {
  const file = tempFile();
  writeBookings(file, sample);
  assert.equal(readBookings(file, "2026-12-13"), undefined);
});

test("readBookings: corrupt JSON gives undefined", () => {
  const file = tempFile();
  writeFileSync(file, "{not json", "utf-8");
  assert.equal(readBookings(file, "2026-12-12"), undefined);
});

test("readBookings: a missing file gives undefined", () => {
  assert.equal(readBookings(tempFile(), "2026-12-12"), undefined);
});

test("detectOthersHidden: canViewOthers false hides others", () => {
  assert.equal(detectOthersHidden([{ userId: "1" }, { userId: "2" }], "1", false), true);
});

test("detectOthersHidden: only my own entries means others are hidden", () => {
  assert.equal(detectOthersHidden([{ userId: "1" }, { userId: "1" }], "1"), true);
});

test("detectOthersHidden: mixed entries mean others are visible", () => {
  assert.equal(detectOthersHidden([{ userId: "1" }, { userId: "2" }], "1", true), false);
});

test("detectOthersHidden: canViewOthers true is never hidden, even with only my entries", () => {
  assert.equal(detectOthersHidden([{ userId: "1" }, { userId: "1" }], "1", true), false);
});

test("detectOthersHidden: no entries and unknown access is not hidden", () => {
  assert.equal(detectOthersHidden([], "1", undefined), false);
});

test("putOffice: starts a new file for today and replaces an office", () => {
  const stale: BookingsFile = { ...sample, date: "2026-12-11" };
  const result = putOffice(undefined, "2026-12-12", "9", () => office({ projects: {} }), "2026-12-12T09:00:00Z");
  assert.equal(result.date, "2026-12-12");
  assert.equal(result.fetchedAt, "2026-12-12T09:00:00Z");
  assert.deepEqual(Object.keys(result.offices), ["9"]);
  // A file for another day is not reused.
  assert.deepEqual(Object.keys(putOffice(stale, "2026-12-12", "9", () => office(), "x").offices), ["9"]);
});

test("putOffice: a failed office keeps its previous bookings and gets the error", () => {
  const result = putOffice(
    sample,
    "2026-12-12",
    "2263",
    (previous) => ({ ...previous!, error: "Busy answered 500" }),
    "2026-12-12T09:00:00Z",
  );
  assert.equal(result.offices["2263"].error, "Busy answered 500");
  assert.deepEqual(result.offices["2263"].entries, sample.offices["2263"].entries);
  assert.equal(sample.offices["2263"].error, undefined, "input is not changed");
});

test("parseEntries: maps Busy hour entries and drops ones without times", () => {
  const raw = [
    {
      id: "23809909",
      userId: "10014",
      startTime: "2026-12-10T13:30:00.000Z",
      stopTime: "2026-12-10T15:30:00.000Z",
      totalMinutes: 120,
      projectId: "1159827",
      description: null,
    },
    { id: 5, userId: 6, startTime: null, stopTime: null, totalMinutes: 60 },
  ];
  assert.deepEqual(parseEntries(raw), [
    {
      id: "23809909",
      userId: "10014",
      start: "2026-12-10T13:30:00.000Z",
      stop: "2026-12-10T15:30:00.000Z",
      minutes: 120,
      projectId: "1159827",
      description: undefined,
    },
  ]);
  assert.deepEqual(parseEntries({ error: "nope" }), []);
});

test("parsePlanner: capacity per user for the day, holidays with no capacity count as leave", () => {
  const raw = {
    rows: [
      {
        user: { id: "10014" },
        items: [
          {
            date: "2026-12-10",
            capacity: 7.5,
            totalHours: 6,
            containsAnnualLeave: false,
            holiday: null,
            dayStart: "09:00:00",
            dayLength: "7.5",
          },
          { date: "2026-12-11", capacity: 7.5, totalHours: 1, containsAnnualLeave: false, holiday: null },
        ],
      },
      {
        user: { id: "10015" },
        items: [
          {
            date: "2026-12-10",
            capacity: 0,
            totalHours: 0,
            containsAnnualLeave: false,
            holiday: { name: "Christmas Eve", capacityMultiplier: "0" },
            dayStart: "08:00:00",
            dayLength: "0",
          },
        ],
      },
      {
        user: { id: "10016" },
        items: [{ date: "2026-12-10", capacity: 7.5, totalHours: 0, containsAnnualLeave: true }],
      },
    ],
  };
  assert.deepEqual(parsePlanner(raw, "2026-12-10"), {
    "10014": { capacityHours: 7.5, bookedHours: 6, onLeave: false, dayStart: "09:00:00", dayLengthHours: 7.5 },
    "10015": { capacityHours: 0, bookedHours: 0, onLeave: true, dayStart: "08:00:00", dayLengthHours: 0 },
    "10016": { capacityHours: 7.5, bookedHours: 0, onLeave: true, dayStart: undefined, dayLengthHours: undefined },
  });
  assert.deepEqual(parsePlanner(null, "2026-12-10"), {});
});

test("parseProjects: maps project id to name", () => {
  assert.deepEqual(parseProjects([{ id: "11", name: "Website" }, { id: 12, name: "Brand" }, { id: 13 }]), {
    "11": "Website",
    "12": "Brand",
  });
  assert.deepEqual(parseProjects(undefined), {});
});

test("officeBookingsStale: missing file or office is stale", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  assert.equal(officeBookingsStale(undefined, "9", now), true);
  const file: BookingsFile = { date: "2026-12-12", fetchedAt: "2026-12-12T11:00:00Z", offices: {} };
  assert.equal(officeBookingsStale(file, "9", now), true);
});

test("officeBookingsStale: the office's own fetchedAt decides, 2 hours by default", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  const file = (fetchedAt: string): BookingsFile => ({
    date: "2026-12-12",
    fetchedAt: "2026-12-12T11:59:00Z",
    offices: { "9": office({ fetchedAt }) },
  });
  assert.equal(officeBookingsStale(file("2026-12-12T10:00:00Z"), "9", now), false);
  assert.equal(officeBookingsStale(file("2026-12-12T09:59:59Z"), "9", now), true);
  assert.equal(officeBookingsStale(file("not a date"), "9", now), true);
  assert.equal(officeBookingsStale(file("2026-12-12T11:30:00Z"), "9", now, 10 * 60_000), true);
});

test("allOfficesFresh: every office fetched without error within the last minute", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  const file = (offices: Record<string, OfficeBookings>): BookingsFile => ({
    date: "2026-12-12",
    fetchedAt: "2026-12-12T11:59:50Z",
    offices,
  });
  const fresh = office({ fetchedAt: "2026-12-12T11:59:30Z" });
  const old = office({ fetchedAt: "2026-12-12T11:58:59Z" });
  assert.equal(allOfficesFresh(file({ "1": fresh, "2": fresh }), ["1", "2"], now, 60_000), true);
  // A run stopped early left one office old.
  assert.equal(allOfficesFresh(file({ "1": fresh, "2": old }), ["1", "2"], now, 60_000), false);
  // A missing office, a failed office, or no file at all.
  assert.equal(allOfficesFresh(file({ "1": fresh }), ["1", "2"], now, 60_000), false);
  assert.equal(allOfficesFresh(file({ "1": fresh, "2": { ...fresh, error: "x" } }), ["1", "2"], now, 60_000), false);
  assert.equal(allOfficesFresh(undefined, ["1"], now, 60_000), false);
  assert.equal(allOfficesFresh(file({ "1": fresh }), [], now, 60_000), false);
});
