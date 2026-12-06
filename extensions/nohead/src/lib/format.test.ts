import { expect, it } from "vitest"
import { dateTime, dateValue, numberValue } from "./format"

// The locale is the machine's, so these match what any locale writes: the
// day, the year and the hour, in the tests' time zone (New York).

it("dateTime writes a timestamp to the minute, in the person's time", () => {
  const text = dateTime("2026-11-09T19:10:14Z")
  expect(text).toMatch(/\b9\b/)
  expect(text).toMatch(/\b2026\b/)
  expect(text).toMatch(/\b(14|2):10\b/)
  expect(text).not.toMatch(/:14\b/)
})

it.each([
  ["a calendar date on its own day", "2026-12-17", undefined, "17", null],
  [
    "a moment in the person's time",
    "2026-12-17T16:00:00Z",
    undefined,
    "17",
    /\b11:00\b/,
  ],
  [
    "a moment in the field's time zone",
    "2026-12-17T16:00:00Z",
    "Asia/Tokyo",
    "18",
    /\b0?1:00\b/,
  ],
  [
    "a moment in the person's time for a zone unknown here",
    "2026-12-17T16:00:00Z",
    "Mars/Olympus",
    "17",
    /\b11:00\b/,
  ],
])("dateValue writes %s", (_, value, timeZone, day, time) => {
  const text = dateValue(value, timeZone)
  expect(text).toMatch(new RegExp(`\\b${day}\\b`))
  expect(text).toMatch(/\b2026\b/)
  if (time) expect(text).toMatch(time)
  else expect(text).not.toMatch(/:/)
})

it("dateValue leaves what isn't a date as it is", () => {
  expect(dateValue("soon")).toBe("soon")
})

it.each([
  ["groups thousands from five digits", 95000, /^95\D000$/],
  ["leaves a year as it is", 2026, /^2026$/],
  ["keeps every stored digit", 3.14159, /^3\D14159$/],
  ["adds none", 2.5, /^2\D5$/],
])("numberValue %s", (_, value, text) => {
  expect(numberValue(value)).toMatch(text)
})
