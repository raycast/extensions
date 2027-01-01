import assert from "node:assert/strict";
import { test } from "node:test";
import { findOccurrenceId, isSameSession } from "../src/api/meetingOccurrences.ts";

const occurrences = [
  { occurrence_id: "1700000000000", start_time: "2027-01-05T15:00:00Z" },
  { occurrence_id: "1700600000000", start_time: "2027-01-12T15:00:00Z" },
];

test("finds the occurrence matching the chosen session", () => {
  assert.equal(findOccurrenceId(occurrences, "2027-01-12T15:00:00Z"), "1700600000000");
});

test("returns undefined when no session matches or there are no occurrences", () => {
  assert.equal(findOccurrenceId(occurrences, "2027-01-19T15:00:00Z"), undefined);
  assert.equal(findOccurrenceId(undefined, "2027-01-12T15:00:00Z"), undefined);
});

test("sessions of the same recurring meeting are told apart by start_time", () => {
  const a = { id: "123", start_time: "2027-01-05T15:00:00Z" };
  const b = { id: "123", start_time: "2027-01-12T15:00:00Z" };
  assert.equal(isSameSession(a, a), true);
  assert.equal(isSameSession(a, b), false);
});
