import assert from "node:assert/strict";
import { test } from "node:test";
import { convert, relativeDay, upcomingFestivals } from "./dates.ts";

const numerics = (text: string) => convert(text).map(({ to, numeric }) => `${to} ${numeric}`);

test("converts a Bikram Sambat date in each form", () => {
  for (const text of ["2083-10-01", "2083/10/1", "1 Magh 2083", "2083 Magh 1", "२०८३-१०-०१", "  1  Magh 2083 "]) {
    assert.deepEqual(numerics(text), ["Gregorian 2027-01-15"], text);
  }
});

test("converts a Gregorian date in each form", () => {
  for (const text of ["15 January 2027", "15 jan 2027", "Jan 15, 2027", "January 15 2027", "2027 Jan 15"]) {
    assert.deepEqual(numerics(text), ["Bikram Sambat 2083-10-01"], text);
  }
  assert.deepEqual(numerics("1 Sept 2026"), numerics("1 September 2026"));
});

const poush14 = { year: 2083, month: 9, day: 14 };
const results = (text: string) => convert(text, poush14).map(({ result }) => result);

test("reads a date without a year as the nearest one, in either calendar", () => {
  for (const text of ["1 Magh", "Magh 1", "1st Magh", "१ माघ", "माघ १"]) {
    assert.deepEqual(results(text), ["Friday, 15 January 2027"], text);
  }
  for (const text of ["30 Dec", "Dec 30", "December 30th"]) {
    assert.deepEqual(results(text), ["Wednesday, 15 Poush 2083"], text);
  }
  assert.deepEqual(results("5 Jan"), ["Tuesday, 21 Poush 2083"]);
  assert.deepEqual(
    convert("31 Dec", { year: 2083, month: 9, day: 19 }).map(({ result }) => result),
    ["Thursday, 16 Poush 2083"],
  );
});

test("reads today, tomorrow and yesterday in both calendars", () => {
  assert.deepEqual(results("Today"), ["Tuesday, 14 Poush 2083", "Tuesday, 29 December 2026"]);
  assert.deepEqual(results("tomorrow"), ["Wednesday, 15 Poush 2083", "Wednesday, 30 December 2026"]);
  assert.deepEqual(results("yesterday"), ["Monday, 13 Poush 2083", "Monday, 28 December 2026"]);
  assert.deepEqual(results("भोलि"), results("tomorrow"));
});

test("allows ordinals, commas and a weekday without a comma", () => {
  for (const text of ["1st Magh 2083", "Magh 1, 2083", "Magh 1,2083", "Friday 1 Magh 2083", "Friday, Magh 1, 2083"]) {
    assert.deepEqual(numerics(text), ["Gregorian 2027-01-15"], text);
  }
  for (const text of [
    "15th January 2027",
    "15 January, 2027",
    "Fri 15 Jan 2027",
    "Friday, January 15, 2027",
    "Jan. 15, 2027",
  ]) {
    assert.deepEqual(numerics(text), ["Bikram Sambat 2083-10-01"], text);
  }
});

test("still converts a full date when today is past the table", () => {
  assert.equal(convert("1 Magh 2083", null)[0].result, "Friday, 15 January 2027");
  assert.deepEqual(convert("today", null), []);
  assert.deepEqual(convert("1 Magh", null), []);
});

test("reads a numeric date that ends with the year day first, unless only month first fits", () => {
  for (const text of ["15/01/2027", "15-1-2027", "15.01.2027", "01/15/2027"]) {
    assert.deepEqual(numerics(text), ["Bikram Sambat 2083-10-01", "Gregorian 1970-04-28"], text);
  }
  assert.deepEqual(numerics("02/01/2027"), numerics("2027-01-02"));
  assert.deepEqual(numerics("01/10/2083"), ["Gregorian 2027-01-15"]);
  assert.deepEqual(numerics("15/01-2027"), []);
});

test("reads Marga as Mangsir", () => {
  for (const text of ["1 Marga 2083", "1 marg 2083", "Marga 1, 2083"]) {
    assert.deepEqual(numerics(text), numerics("1 Mangsir 2083"), text);
  }
});

test("shows both readings of a year that both calendars have, the nearest to today first", () => {
  assert.deepEqual(numerics("2000-01-15"), ["Bikram Sambat 2056-10-01", "Gregorian 1943-04-28"]);
});

test("names the weekday and the source date", () => {
  const [conversion] = convert("1 Magh 2083");
  assert.equal(conversion.source, "Friday, 1 Magh 2083");
  assert.equal(conversion.result, "Friday, 15 January 2027");
});

test("has no reading for text that is not a date in the table", () => {
  for (const text of [
    "",
    "hello",
    "2083-13-01",
    "30 Feb 2027",
    "15 Foo 2027",
    "15 Foo",
    "Magh",
    "15",
    "30 Feb",
    "1 January 1900",
    "2100-01-01",
  ]) {
    assert.deepEqual(convert(text), [], text);
  }
});

test("lists festivals from today on, in date order", () => {
  const upcoming = upcomingFestivals({ year: 2083, month: 10, day: 1 });
  assert.equal(upcoming[0].daysAway, 0);
  assert.ok(upcoming.some(({ en, isPublicHoliday }) => en.includes("Maghe Sankranti") && isPublicHoliday));
  const days = upcoming.map(({ daysAway }) => daysAway);
  assert.deepEqual(
    days,
    days.toSorted((a, b) => a - b),
  );
});

test("lists no festivals after the last year with data", () => {
  assert.deepEqual(upcomingFestivals({ year: 2084, month: 1, day: 1 }), []);
});

test("describes how far away a day is", () => {
  assert.deepEqual([0, 1, 2].map(relativeDay), ["Today", "Tomorrow", "In 2 days"]);
});

test("reads back the dates it writes, and refuses the wrong weekday", () => {
  assert.equal(convert("Friday, 15 January 2027")[0].result, "Friday, 1 Magh 2083");
  assert.equal(convert("Friday, 1 Magh 2083")[0].result, "Friday, 15 January 2027");
  assert.deepEqual(convert("Monday, 15 January 2027"), []);
});

test("lists no festival twice, so list rows have unique keys", () => {
  const keys = upcomingFestivals({ year: 2083, month: 1, day: 1 }).map(
    ({ date, en }) => `${date.month}-${date.day} ${en}`,
  );
  assert.equal(new Set(keys).size, keys.length);
});
