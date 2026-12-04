import test from "node:test";
import assert from "node:assert/strict";
import { buildExpression, explain, presets, previewSchedule } from "../src/schedule";

const start = new Date("2026-12-04T08:58:10Z");
test("five-minute preview crosses the hour with five future instants", () => {
  const result = explain("  */5  * * * * ", "UTC", start);
  assert.equal(result.description, "Every 5 minutes");
  assert.deepEqual(
    result.dates.map((d) => d.toISOString()),
    ["00", "05", "10", "15", "20"].map(
      (m) => "2026-12-04T09:" + m + ":00.000Z",
    ),
  );
});
test("weekday schedule interprets the selected zone and skips weekends", () => {
  const vn = explain("0 9 * * 1-5", "Asia/Ho_Chi_Minh", start);
  assert.equal(vn.description, "At 09:00, Monday through Friday");
  assert.equal(vn.dates[0].toISOString(), "2026-12-07T02:00:00.000Z");
  assert.equal(
    explain(vn.expression, "UTC", start).dates[0].toISOString(),
    "2026-12-04T09:00:00.000Z",
  );
});
test("an explicit time zone suffix overrides the selected default", () => {
  const raw = "0 12 * * 7";
  const defaultZone = "Asia/Ho_Chi_Minh";
  const singapore = explain(`${raw} sgt`, defaultZone, start);
  assert.equal(singapore.expression, raw);
  assert.equal(singapore.input, `${raw} SGT`);
  assert.equal(singapore.zone, "Asia/Singapore");
  assert.equal(singapore.dates[0].toISOString(), "2026-12-06T04:00:00.000Z");
  assert.equal(explain(`${raw} UTC`, defaultZone, start).dates[0].toISOString(), "2026-12-06T12:00:00.000Z");
  assert.equal(explain(raw, defaultZone, start).dates[0].toISOString(), "2026-12-06T05:00:00.000Z");
});
test("an IANA time zone suffix keeps its daylight-saving rules", () => {
  const result = explain("0 9 * * * America/New_York", "UTC", new Date("2026-03-07T00:00:00Z"));
  assert.deepEqual(result.dates.slice(0, 2).map((date) => date.toISOString()), [
    "2026-03-07T14:00:00.000Z",
    "2026-03-08T13:00:00.000Z",
  ]);
  assert.throws(() => explain("0 9 * * * CST", "UTC", start), /time zone.*CST/i);
  assert.throws(() => explain("0 9 * * * Asia/Nowhere", "UTC", start), /time zone.*Asia\/Nowhere/i);
  assert.throws(() => explain("0 0 9 * * *", "UTC", start), /5 fields/i);
});
test("daily wall time follows the daylight-saving offset change", () => {
  const result = explain(
    "0 9 * * *",
    "America/New_York",
    new Date("2026-03-07T00:00:00Z"),
  );
  assert.deepEqual(
    result.dates.slice(0, 2).map((d) => d.toISOString()),
    ["2026-03-07T14:00:00.000Z", "2026-03-08T13:00:00.000Z"],
  );
});
test("the exact current boundary is excluded", () => {
  assert.equal(
    explain(
      "* * * * *",
      "UTC",
      new Date("2026-12-04T10:00:00Z"),
    ).dates[0].getUTCMinutes(),
    1,
  );
});
test("all presets produce five runs", () => {
  for (const [, expr] of presets)
    assert.equal(explain(expr, "UTC", start).dates.length, 5);
});
test("invalid and unsupported expressions never return partial results", () => {
  for (const expr of [
    "",
    "0 * *",
    "* * * * * *",
    "60 * * * *",
    "*/0 * * * *",
    "0 0 31 FEB *",
    "@daily",
    "0 0 ? * MON",
    "0 0 * * friL",
    "0 0 1 * MON",
    "1,,5 * * * *",
  ])
    assert.throws(() => explain(expr, "UTC", start), expr);
});
test("weekday names yield the same instants as numbers", () => {
  assert.deepEqual(
    explain("0 9 * * mon-fri", "UTC", start).dates,
    explain("0 9 * * 1-5", "UTC", start).dates,
  );
});
test("weekday step descriptions name the days the schedule actually runs", () => {
  const sunday = explain("0 9 * * 7/2", "UTC", start);
  assert.equal(sunday.description, "At 09:00, only on Sunday");
  assert.ok(sunday.dates.every((date) => date.getUTCDay() === 0));

  const alternating = explain("0 9 * * MON/2", "UTC", start);
  assert.equal(
    alternating.description,
    "At 09:00, only on Sunday, Monday, Wednesday, and Friday",
  );
  assert.deepEqual(
    alternating.dates.map((date) => date.getUTCDay()),
    [5, 0, 1, 3, 5],
  );
});
test("weekday ranges that span the whole week describe a daily schedule", () => {
  const result = explain("0 9 * * SUN-7", "UTC", start);
  assert.equal(result.description, "At 09:00");
  assert.deepEqual(result.dates.map((date) => date.getUTCDay()), [5, 6, 0, 1, 2]);
});
test("mixed month lists and steps describe the union of their months", () => {
  const result = explain("0 9 1 1/4,2 *", "UTC", start);
  assert.match(result.description, /January, February, May, and September/);
  assert.deepEqual(result.dates.map((date) => date.getUTCMonth() + 1), [1, 2, 5, 9, 1]);
});
test("mixed day rules offer both repairs without changing the time zone", () => {
  const preview = previewSchedule("*/5 9 1,15 * 6,0 SGT", "UTC", start);
  assert.equal(preview.result, undefined);
  assert.match(preview.error ?? "", /Both day fields are restricted/);
  assert.equal(preview.dayConflict?.dayOfMonthOnly, "*/5 9 1,15 * * SGT");
  assert.equal(preview.dayConflict?.weekdayOnly, "*/5 9 * * 6,0 SGT");
});
test("out-of-range minutes identify the field and its accepted range", () => {
  assert.throws(() => explain("60 * * * *", "UTC", start), /minute.*0–59/i);
});
test("a time step with one matching hour describes the actual time", () => {
  const result = explain("0 23/2 * * *", "UTC", start);
  assert.equal(result.description, "At 23:00");
  assert.ok(result.dates.every((date) => date.getUTCHours() === 23));
});
test("builder uses strict 24-hour time", () => {
  assert.equal(buildExpression("1-5", "08:30"), "30 8 * * 1-5");
  assert.equal(buildExpression("0", "00:00"), "0 0 * * 0");
  for (const time of ["24:00", "09:60", "8:30", ""])
    assert.throws(() => buildExpression("*", time));
});
