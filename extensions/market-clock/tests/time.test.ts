import assert from "node:assert/strict";
import { test } from "node:test";
import { shiftCalendarDays } from "../src/lib/time";
import { parseTimeQuery } from "../src/lib/time-query";
import { dayBounds } from "../src/lib/timeline";

const ny = "America/New_York";
const now = new Date("2026-12-18T15:00:00Z");

test("next and previous day preserve local time across both DST changes", () => {
  for (const [before, after] of [
    ["2026-03-07T23:30:00-05:00", "2026-03-08T23:30:00-04:00"],
    ["2026-11-01T00:30:00-04:00", "2026-11-02T00:30:00-05:00"],
  ]) {
    assert.deepEqual(shiftCalendarDays(new Date(before), 1, ny), new Date(after));
    assert.deepEqual(shiftCalendarDays(new Date(after), -1, ny), new Date(before));
  }
});

test("day navigation advances through a missing hour and the grid uses actual day lengths", () => {
  const shifted = shiftCalendarDays(new Date("2026-03-07T02:30:00-05:00"), 1, ny);
  assert.deepEqual(shifted, new Date("2026-03-08T03:30:00-04:00"));
  for (const [day, hours] of [
    [shifted, 23],
    [new Date("2026-11-01T15:00Z"), 25],
  ] as const) {
    const { start, end } = dayBounds(day, ny);
    assert.equal(end.getTime() - start.getTime(), hours * 3600000);
  }
});

test("documented local, zoned, calendar and relative queries resolve to exact instants", () => {
  for (const [query, instant] of [
    ["3pm", "2026-12-18T20:00Z"],
    ["mon 9:30", "2026-12-21T14:30Z"],
    ["tomorrow 8 am ET", "2026-12-19T13:00Z"],
    ["24 dec 13:00", "2026-12-24T18:00Z"],
    ["jan 5 noon", "2027-01-05T17:00Z"],
    ["2028-02-29 9:30am ist", "2028-02-29T04:00Z"],
    ["in 90m", "2026-12-18T16:30Z"],
    ["-30m", "2026-12-18T14:30Z"],
  ])
    assert.deepEqual(parseTimeQuery(query, now, ny).at, new Date(instant), query);
});

test("invalid dates, DST gaps, conflicting terms and unrecognized tokens fail as a whole", () => {
  for (const query of [
    "2027-02-29",
    "2027-13-01",
    "apr 31",
    "dec 0",
    "2026-03-08 02:30 et",
    "dec 24 25:00",
    "mon 12:61",
    "3pm xyz",
    "8am et jst",
    "today tomorrow",
    "3pm 4pm",
    "noon constructor",
    "",
  ])
    assert.equal(parseTimeQuery(query, now, ny).at, undefined, query);
});

test("relative queries start at the correct occurrence of a repeated hour", () => {
  const repeated = new Date("2026-11-01T01:15:00-05:00");
  assert.deepEqual(parseTimeQuery("+2h", repeated, ny).at, new Date("2026-11-01T08:15Z"));
});
