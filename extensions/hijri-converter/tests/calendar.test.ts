import test from "node:test";
import assert from "node:assert/strict";
import {
  calendarLabel,
  convertGregorianToHijri as toHijri,
  convertHijriToGregorian as toGregorian,
  getDayName,
  getHijriDaysInMonth,
  gregorianToJdn,
  jdnToGregorian,
  parseYear,
  isValidYear,
} from "../src/utils";
import { calendarFile, countdown, upcomingDays } from "../src/observances";
import { monthStarts } from "../src/diyanet";

const date = (year: number, month: number, day: number) => ({ year, month, day });
const sa = "ummalqura",
  tr = "diyanet";

test("Raycast #35154: allow 30 Shaban and reject 30 Ramadan in 1448", () => {
  assert.equal(getHijriDaysInMonth(1448, 8, sa), 30);
  assert.deepEqual(toGregorian(date(1448, 8, 30), sa), date(2027, 2, 7));
  assert.equal(getHijriDaysInMonth(1448, 9, sa), 29);
  assert.throws(() => toGregorian(date(1448, 9, 30), sa), RangeError);
  assert.deepEqual(toHijri(date(2027, 3, 9), sa), date(1448, 10, 1));
  assert.equal(getHijriDaysInMonth(1447, 9, sa), 30);
});

test("Gregorian leap years, invalid inputs and Hijri epoch", () => {
  for (const d of [date(1900, 2, 29), date(2025, 2, 29), date(2025, 0, 1), date(2025, 12, 32), date(622, 7, 18)])
    assert.throws(() => toHijri(d, sa), RangeError);
  for (const d of [date(0, 1, 1), date(1447, 2, 0), date(1447, 1, 1.5), date(1447, 13, 1), date(NaN, 1, 1)])
    assert.throws(() => toGregorian(d, sa), RangeError);
  assert.deepEqual(toGregorian(toHijri(date(2000, 2, 29), sa), sa), date(2000, 2, 29));
  assert.deepEqual(toGregorian(date(1, 1, 1), sa), date(622, 7, 19));
  assert.equal(getDayName(date(622, 7, 19)), "Friday");
  assert.equal(calendarLabel(date(1501, 1, 1), sa), "Civil estimate");
  assert.equal(getHijriDaysInMonth(1, 12, sa), 29);
  assert.equal(getHijriDaysInMonth(2, 12, sa), 30);
});

test("Arabic, Persian and Latin digits only", () => {
  for (const input of ["1448", " ١٤٤٨ ", "۱۴۴۸"]) assert.equal(parseYear(input), 1448);
  for (const input of ["0", "", " ", "-1", "1e3", "0xA", "1.2", "1.0", "9007199254740992"])
    assert.ok(!isValidYear(parseYear(input)));
});

test("all 51,383 Umm al-Qura dates round-trip including historical exceptions", () => {
  const first = gregorianToJdn(date(1937, 3, 14)),
    last = gregorianToJdn(date(2077, 11, 17));
  assert.equal(last - first, 51383);
  for (let n = first - 1; n <= last; n++) {
    const g = jdnToGregorian(n);
    const h = toHijri(g, sa);
    assert.deepEqual(toGregorian(h, sa), g);
    assert.equal(calendarLabel(h, sa), n < first || n === last ? "Civil estimate" : "Umm al-Qura");
  }
});

test("month transitions, including both seams of the civil fallback", () => {
  for (let y = 1; y <= 2100; y++)
    for (let m = 1; m <= 12; m++) {
      const end = getHijriDaysInMonth(y, m, sa);
      const last = date(y, m, end);
      assert.deepEqual(toHijri(toGregorian(last, sa), sa), last);
      assert.throws(() => toGregorian(date(y, m, end + 1), sa), RangeError);
    }
});

test("Diyanet data is contiguous, reversible and matches published differences", () => {
  assert.equal(monthStarts.length, 173);
  assert.deepEqual(toHijri(date(2026, 11, 10), tr), date(1448, 6, 1));
  assert.deepEqual(toHijri(date(2026, 11, 10), sa), date(1448, 5, 30));
  assert.equal(getHijriDaysInMonth(1448, 5, tr), 29);
  assert.equal(getHijriDaysInMonth(1448, 5, sa), 30);
  for (let i = 1; i < monthStarts.length; i++) assert.ok([29, 30].includes(monthStarts[i] - monthStarts[i - 1]));
  const first = gregorianToJdn(date(2022, 1, 4)),
    end = gregorianToJdn(date(2035, 12, 1));
  for (let n = first - 1; n <= end; n++) {
    const g = jdnToGregorian(n),
      h = toHijri(g, tr);
    assert.deepEqual(toGregorian(h, tr), g);
    assert.equal(calendarLabel(h, tr), n < first || n === end ? "Umm al-Qura" : "Diyanet");
  }
});

test("one occurrence per observance, sorted from today, rolling over the Hijri year", () => {
  for (const calendar of [sa, tr] as const) {
    const events = upcomingDays(date(2027, 3, 8), calendar);
    assert.equal(new Set(events.map((e) => e.name)).size, 8);
    assert.equal(events[0].name, "Eid al-Fitr");
    assert.equal(countdown(events[0].days), "Tomorrow");
    assert.deepEqual(
      events.map((e) => e.days),
      events.map((e) => e.days).sort((a, b) => a - b),
    );
    assert.equal(events.at(-1)?.hijri.year, 1449);
    assert.equal(countdown(upcomingDays(date(2027, 3, 9), calendar)[0].days), "Today");
    assert.equal(upcomingDays(date(2027, 3, 10), calendar)[0].name, "Day of Arafah");
  }
});

test("calendar exports are stable all-day reminders with exclusive ends and UTC timestamps", () => {
  const event = upcomingDays(date(2027, 3, 4), tr)[0];
  assert.equal(event.name, "Laylat al-Qadr");
  const file = calendarFile(event, new Date("2026-12-14T20:15:19Z"));
  const lines = file.split("\r\n");
  for (const expected of [
    "DTSTAMP:20261214T201519Z",
    "DTSTART;VALUE=DATE:20270305",
    "DTEND;VALUE=DATE:20270306",
    "SUMMARY:Laylat al-Qadr (evening)",
    "TRANSP:TRANSPARENT",
  ])
    assert.ok(lines.includes(expected));
  assert.ok(file.endsWith("END:VCALENDAR\r\n"));
  assert.ok(lines.every((line) => Buffer.byteLength(line) <= 75));
  assert.equal(
    lines.find((l) => l.startsWith("UID:")),
    calendarFile(event)
      .split("\r\n")
      .find((l) => l.startsWith("UID:")),
  );
});
