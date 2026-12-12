process.env.TZ = "Europe/Oslo";

import { test } from "node:test";
import assert from "node:assert/strict";
import { personBookings, statusOf } from "../src/lib/person-bookings.ts";
import type { BookingEntry, BookingsFile, OfficeBookings } from "../src/lib/bookings-store.ts";

// 10:00 in Oslo (UTC+1 in December).
const now = new Date("2026-12-12T09:00:00Z");
const fetchedAt = "2026-12-12T08:42:00Z";

function entry(userId: string, start: string, stop: string, projectId?: string): BookingEntry {
  return {
    id: `${userId}-${start}`,
    userId,
    start,
    stop,
    minutes: (Date.parse(stop) - Date.parse(start)) / 60000,
    projectId,
  };
}

const cap = { capacityHours: 7.5, bookedHours: 0, onLeave: false, dayStart: "08:00:00", dayLengthHours: 8 };

function office(extra: Partial<OfficeBookings> = {}): OfficeBookings {
  return {
    fetchedAt,
    othersHidden: false,
    entries: [
      entry("u1", "2026-12-12T08:00:00Z", "2026-12-12T11:00:00Z", "p1"),
      entry("u2", "2026-12-12T12:00:00Z", "2026-12-12T13:00:00Z"),
    ],
    mine: [entry("me", "2026-12-12T08:30:00Z", "2026-12-12T10:00:00Z", "p1")],
    capacity: { u1: cap, u2: cap, me: cap },
    projects: { p1: "Kunde X" },
    ...extra,
  };
}

const file = (o: OfficeBookings): BookingsFile => ({ date: "2026-12-12", fetchedAt, offices: { w1: o } });

test("booked colleague: status, timeline, hours and update time", () => {
  const b = personBookings(file(office()), { officeId: "w1", userId: "u1" }, false, now);
  assert.equal(b.kind, "ok");
  if (b.kind !== "ok") return;
  assert.equal(b.status.kind, "booked");
  if (b.status.kind === "booked") {
    assert.equal(b.status.label, "Kunde X");
    assert.equal(b.status.until, "12:00");
  }
  assert.equal(b.timeline.length, 1);
  assert.equal(b.bookedHours, 3);
  assert.equal(b.capacityHours, 7.5);
  assert.equal(b.updated, "09:42");
  assert.equal(b.failed, false);
});

test("colleague with nothing now in working hours is not booked", () => {
  const b = personBookings(file(office()), { officeId: "w1", userId: "u2" }, false, now);
  assert.equal(statusOf(b).kind, "notBooked");
});

test("only the person's own entries are used", () => {
  const b = personBookings(file(office()), { officeId: "w1", userId: "u3" }, false, now);
  assert.equal(b.kind === "ok" && b.timeline.length, 0);
});

test("no file or no office gives missing and no status", () => {
  assert.equal(personBookings(undefined, { officeId: "w1", userId: "u1" }, false, now).kind, "missing");
  const b = personBookings(file(office()), { officeId: "w2", userId: "u1" }, false, now);
  assert.equal(b.kind, "missing");
  assert.equal(statusOf(b).kind, "none");
});

test("an office that failed before any data is an error, never not booked", () => {
  const empty = office({ error: "boom", entries: [], mine: [], capacity: {}, projects: {} });
  const b = personBookings(file(empty), { officeId: "w1", userId: "u2" }, false, now);
  assert.equal(b.kind, "error");
  assert.equal(statusOf(b).kind, "none");
});

test("a failed fetch keeps the earlier data and says so", () => {
  const b = personBookings(file(office({ error: "boom" })), { officeId: "w1", userId: "u1" }, false, now);
  assert.equal(b.kind === "ok" && b.failed, true);
});

test("data older than 2 hours is stale", () => {
  const b = personBookings(
    file(office({ fetchedAt: "2026-12-12T06:59:00Z" })),
    { officeId: "w1", userId: "u1" },
    false,
    now,
  );
  assert.deepEqual(b, { kind: "stale", since: "07:59" });
  assert.equal(statusOf(b).kind, "none");
});

test("others hidden: no status for colleagues", () => {
  const b = personBookings(file(office({ othersHidden: true })), { officeId: "w1", userId: "u2" }, false, now);
  assert.equal(b.kind, "hidden");
});

test("others hidden: I still see my own bookings from mine", () => {
  const b = personBookings(file(office({ othersHidden: true })), { officeId: "w1", userId: "me" }, true, now);
  assert.equal(b.kind, "ok");
  if (b.kind !== "ok") return;
  assert.equal(b.status.kind, "booked");
  assert.equal(b.bookedHours, 1.5);
});

test("no planner day: capacity unknown", () => {
  const b = personBookings(file(office({ capacity: {} })), { officeId: "w1", userId: "u2" }, false, now);
  assert.equal(b.kind === "ok" && b.capacityHours, undefined);
  assert.equal(statusOf(b).kind, "none");
});
