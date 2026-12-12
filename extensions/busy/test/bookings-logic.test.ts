process.env.TZ = "Europe/Oslo";

import { test } from "node:test";
import assert from "node:assert/strict";
import { dayTimeline, entryLabel, personStatus, summarizeMyDay } from "../src/lib/bookings-logic.ts";
import type { BookingEntry, DayCapacity } from "../src/lib/bookings-store.ts";

const projects = { p1: "Kunde X", p2: "Kunde Y" };

function entry(start: string, stop: string, extra: Partial<BookingEntry> = {}): BookingEntry {
  const minutes = (Date.parse(stop) - Date.parse(start)) / 60000;
  return { id: `${start}-${stop}`, userId: "u1", start, stop, minutes, ...extra };
}

const workday: DayCapacity = {
  capacityHours: 7.5,
  bookedHours: 0,
  onLeave: false,
  dayStart: "08:00:00",
  dayLengthHours: 8,
};

test("booked now", () => {
  const e = entry("2026-12-14T08:00:00Z", "2026-12-14T11:00:00Z", { projectId: "p1" });
  const s = personStatus([e], workday, new Date("2026-12-14T09:00:00Z"), projects);
  assert.equal(s.kind, "booked");
  if (s.kind === "booked") {
    assert.equal(s.until, "12:00");
    assert.equal(s.label, "Kunde X");
  }
});

test("stop is exclusive", () => {
  const e = entry("2026-12-14T08:00:00Z", "2026-12-14T09:00:00Z");
  const s = personStatus([e], workday, new Date("2026-12-14T09:00:00Z"), projects);
  assert.equal(s.kind, "notBooked");
});

test("formats UTC entry in local time", () => {
  const e = entry("2026-12-14T07:00:00Z", "2026-12-14T08:30:00Z", { projectId: "p1", description: "Konsept" });
  const t = dayTimeline([e], projects, new Date("2026-12-14T07:30:00Z"));
  assert.equal(t[0].time, "08:00–09:30");
  assert.equal(t[0].label, "Kunde X");
  assert.equal(t[0].detail, "Konsept");
  assert.equal(t[0].isNow, true);
});

test("timeline sorted by start", () => {
  const a = entry("2026-12-14T12:00:00Z", "2026-12-14T13:00:00Z");
  const b = entry("2026-12-14T08:00:00Z", "2026-12-14T09:00:00Z");
  const t = dayTimeline([a, b], projects, new Date("2026-12-14T10:00:00Z"));
  assert.deepEqual(
    t.map((x) => x.time),
    ["09:00–10:00", "13:00–14:00"],
  );
  assert.equal(t[0].isNow, false);
});

test("entryLabel falls back", () => {
  assert.equal(
    entryLabel(entry("2026-12-14T08:00:00Z", "2026-12-14T09:00:00Z", { description: "Møte" }), projects),
    "Møte",
  );
  assert.equal(entryLabel(entry("2026-12-14T08:00:00Z", "2026-12-14T09:00:00Z"), projects), "Booked");
});

test("not booked within working hours", () => {
  const s = personStatus([], workday, new Date("2026-12-14T09:00:00Z"), projects); // 10:00 local
  assert.equal(s.kind, "notBooked");
});

test("none outside working hours", () => {
  assert.equal(personStatus([], workday, new Date("2026-12-14T18:00:00Z"), projects).kind, "none"); // 19:00
  assert.equal(
    personStatus([], { ...workday, capacityHours: 0 }, new Date("2026-12-13T09:00:00Z"), projects).kind,
    "none",
  );
  assert.equal(personStatus([], undefined, new Date("2026-12-14T09:00:00Z"), projects).kind, "none");
});

test("falls back to 08:00 for 8 h without dayStart", () => {
  const cap = { capacityHours: 7.5, bookedHours: 0, onLeave: false };
  assert.equal(personStatus([], cap, new Date("2026-12-14T09:00:00Z"), projects).kind, "notBooked");
  assert.equal(personStatus([], cap, new Date("2026-12-14T18:00:00Z"), projects).kind, "none");
});

test("on leave wins", () => {
  const e = entry("2026-12-14T08:00:00Z", "2026-12-14T11:00:00Z");
  const s = personStatus([e], { ...workday, onLeave: true }, new Date("2026-12-14T09:00:00Z"), projects);
  assert.equal(s.kind, "onLeave");
});

test("summarizeMyDay merges offices", () => {
  const a = entry("2026-12-14T07:00:00Z", "2026-12-14T10:00:00Z", { projectId: "p1" }); // 180
  const b = entry("2026-12-14T11:30:00Z", "2026-12-14T14:30:00Z", { projectId: "p2" }); // 180
  const c = entry("2026-12-14T15:00:00Z", "2026-12-14T15:30:00Z"); // 30
  const caps = [workday, { ...workday, capacityHours: 6 }];
  const s = summarizeMyDay([a, b, c], caps, new Date("2026-12-14T09:00:00Z"), projects);
  assert.equal(s.bookedHours, 6.5);
  assert.equal(s.capacityHours, 7.5);
  assert.deepEqual(s.now, { label: "Kunde X", until: "11:00" });
  assert.deepEqual(s.next, { label: "Kunde Y", at: "12:30" });
});

test("summarizeMyDay with nothing", () => {
  const s = summarizeMyDay([], [], new Date("2026-12-14T09:00:00Z"), projects);
  assert.deepEqual(s, { bookedHours: 0, capacityHours: 0 });
});
