import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  addDays,
  dateOnlyDue,
  dueBucket,
  dueDayKey,
  dueFromPicker,
  isSkippable,
  localDayKey,
  pickerValue,
  postponeToTomorrow,
} from "../src/dates";

const originalTZ = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalTZ;
});

const ZONES = ["Pacific/Kiritimati", "America/Los_Angeles", "Pacific/Pago_Pago", "UTC", "Europe/Warsaw"];

test("date-only due date is its UTC calendar date in every zone (no zone shift)", () => {
  for (const tz of ZONES) {
    process.env.TZ = tz;
    assert.equal(dueDayKey("2026-12-04T12:00:00Z", false), "2026-12-04", tz);
    assert.equal(dueDayKey("2026-12-04T00:00:00Z", false), "2026-12-04", tz);
  }
});

test("timed due date is read in local time", () => {
  process.env.TZ = "America/Los_Angeles";
  assert.equal(dueDayKey("2026-12-05T03:00:00Z", true), "2026-12-04");
  process.env.TZ = "Europe/Warsaw";
  assert.equal(dueDayKey("2026-12-04T23:30:00Z", true), "2026-12-05");
});

test("addDays crosses month, year and DST boundaries", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  process.env.TZ = "Europe/Warsaw";
  assert.equal(addDays("2026-03-28", 1), "2026-03-29");
});

test("dueBucket compares calendar days in local time", () => {
  process.env.TZ = "Pacific/Kiritimati"; // UTC+14
  const now = new Date("2026-12-04T10:00:00Z"); // local Dec 5 00:00
  assert.equal(localDayKey(now), "2026-12-05");
  const dateOnly = (key: string) => ({ due_date: dateOnlyDue(key), due_date_has_time: false });
  assert.equal(dueBucket(dateOnly("2026-12-05"), now), "today");
  assert.equal(dueBucket(dateOnly("2026-12-04"), now), "overdue");
  assert.equal(dueBucket(dateOnly("2026-12-06"), now), "upcoming");
  assert.equal(dueBucket({ due_date: null, due_date_has_time: false }, now), "none");
  // Timed task earlier today is today, not overdue.
  assert.equal(dueBucket({ due_date: "2026-12-04T10:30:00Z", due_date_has_time: true }, now), "today");
  assert.equal(dueBucket({ due_date: "2026-12-04T09:00:00Z", due_date_has_time: true }, now), "overdue");
});

test("isSkippable: due today or earlier, not done, not archived, has a date", () => {
  process.env.TZ = "UTC";
  const now = new Date("2026-12-04T15:00:00Z");
  const base = { due_date: dateOnlyDue("2026-12-04"), due_date_has_time: false, status: "TODO", is_archived: false };
  assert.ok(isSkippable(base, now));
  assert.ok(isSkippable({ ...base, due_date: dateOnlyDue("2026-11-30") }, now));
  assert.ok(!isSkippable({ ...base, due_date: dateOnlyDue("2026-12-05") }, now));
  assert.ok(!isSkippable({ ...base, status: "DONE" }, now));
  assert.ok(!isSkippable({ ...base, is_archived: true }, now));
  assert.ok(!isSkippable({ ...base, due_date: null }, now));
});

test("postponeToTomorrow keeps the time of day for timed tasks, date-only otherwise", () => {
  process.env.TZ = "Europe/Warsaw";
  const now = new Date("2026-12-04T20:00:00Z"); // local Dec 4 21:00
  assert.deepEqual(postponeToTomorrow({ due_date: dateOnlyDue("2026-12-01"), due_date_has_time: false }, now), {
    due_date: "2026-12-05T12:00:00.000Z",
    due_date_has_time: false,
  });
  assert.deepEqual(postponeToTomorrow({ due_date: null, due_date_has_time: false }, now), {
    due_date: "2026-12-05T12:00:00.000Z",
    due_date_has_time: false,
  });
  // Due Dec 2 at 09:15 local (08:15Z) → Dec 5 at 09:15 local.
  assert.deepEqual(postponeToTomorrow({ due_date: "2026-12-02T08:15:00Z", due_date_has_time: true }, now), {
    due_date: "2026-12-05T08:15:00.000Z",
    due_date_has_time: true,
  });
});

test("date picker round trip keeps the calendar date", () => {
  for (const tz of ZONES) {
    process.env.TZ = tz;
    const task = { due_date: dateOnlyDue("2026-12-04"), due_date_has_time: false };
    const picked = pickerValue(task);
    assert.equal(picked && localDayKey(picked), "2026-12-04", tz);
    assert.deepEqual(dueFromPicker(picked, true), task, tz);
  }
  process.env.TZ = "Europe/Warsaw";
  const at = new Date("2026-12-04T13:45:00Z");
  assert.deepEqual(dueFromPicker(at, false), { due_date: "2026-12-04T13:45:00.000Z", due_date_has_time: true });
  assert.deepEqual(dueFromPicker(null, false), { due_date: null, due_date_has_time: false });
});
