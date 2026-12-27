// Run with: npx tsx src/next-up.test.ts
import assert from "node:assert/strict";
import type { CalEvent } from "./events";
import { nextEventCard, nextUp, nextUpTitle } from "./next-up";

// Invented events around Tuesday, Sep 15, 2026, at noon
const at = (day: number, h: number, m = 0) => new Date(2026, 8, day, h, m);
const NOON = at(15, 12);

/** As the helper prints it: ISO 8601 with the local offset. */
function iso(d: Date): string {
  const two = (n: number) => String(Math.abs(n)).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const date = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const time = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
  return `${date}T${time}${off < 0 ? "-" : "+"}${two(Math.trunc(off / 60))}:${two(off % 60)}`;
}

function event(title: string, start: Date, end: Date, more: Partial<CalEvent> = {}): CalEvent {
  return {
    id: title,
    title,
    start: iso(start),
    end: iso(end),
    occurrence: "",
    allDay: false,
    recurring: false,
    location: "",
    url: "",
    notes: "",
    status: "confirmed",
    myStatus: "",
    organizer: "",
    attendees: [],
    calendarId: "demo",
    calendarTitle: "Demo",
    calendarColor: "#336699",
    ...more,
  };
}

const plain = (s: string | undefined) => s?.replace(/\u202f/g, " ");
const title = (events: CalEvent[] | undefined, now = NOON) => plain(nextUpTitle(events, now));
const card = (events: CalEvent[], now = NOON) => {
  const c = nextEventCard(nextUp(events, now), now);
  return [c.title, plain(c.subtitle)];
};

// Later today
const kickoff = event("Kickoff call", at(15, 14), at(15, 14, 30));
assert.deepEqual(card([kickoff], at(15, 12, 18)), ["Kickoff call", "2:00 PM – 2:30 PM · in 1h 42m"]);
assert.equal(title([kickoff], at(15, 12, 18)), "Next: Kickoff call · in 1h 42m");

// On now
assert.deepEqual(card([kickoff], at(15, 14, 10)), ["Kickoff call", "2:00 PM – 2:30 PM · ends in 20m"]);
assert.equal(title([kickoff], at(15, 14, 10)), "Now: Kickoff call · ends in 20m");
assert.equal(nextUp([kickoff], at(15, 14))?.state, "now"); // from its first moment
assert.equal(nextUp([kickoff], at(15, 14, 30)), undefined); // until its last

// Tomorrow, later in the week, and a week from today
const tomorrow = event("Kickoff call", at(16, 9), at(16, 10));
assert.deepEqual(card([tomorrow]), ["Kickoff call", "Tomorrow 9:00 AM"]);
assert.equal(title([tomorrow]), "Next: Kickoff call · tomorrow 9:00 AM");
const thursday = event("Kickoff call", at(17, 9), at(17, 10));
assert.deepEqual(card([thursday]), ["Kickoff call", "Thu 9:00 AM"]);
assert.equal(title([thursday]), "Next: Kickoff call · Thu 9:00 AM");
const nextTuesday = event("Kickoff call", at(22, 9), at(22, 10));
assert.deepEqual(card([nextTuesday]), ["Kickoff call", "Tue 9/22 9:00 AM"]);

// Nothing, and not loaded yet
assert.deepEqual(card([]), ["Nothing coming up this week", undefined]);
assert.equal(title([]), "Nothing coming up this week");
assert.equal(title(undefined), undefined);

// The next event takes over from the one that's on when it's 10 minutes away
const long = event("Planning", at(15, 11), at(15, 13));
const soon = event("Standup", at(15, 12, 30), at(15, 12, 45));
assert.equal(nextUp([long, soon], at(15, 12, 19))?.event.title, "Planning");
assert.equal(nextUp([long, soon], at(15, 12, 20))?.event.title, "Standup");
assert.deepEqual(card([long, soon], at(15, 12, 20)), ["Standup", "12:30 PM – 12:45 PM · in 10m"]);
assert.equal(title([long, soon], at(15, 12, 20)), "Next: Standup · in 10m");

// Two on at once: the one that ends first
assert.equal(nextUp([long, soon], at(15, 12, 35))?.event.title, "Standup");
assert.equal(nextUp([long, soon], at(15, 12, 50))?.event.title, "Planning");

// All-day, declined and canceled events are skipped
const skipped = [
  event("Holiday", at(15, 0), at(15, 23, 59), { allDay: true }),
  event("Declined", at(15, 12, 30), at(15, 13), { myStatus: "declined" }),
  event("Canceled", at(15, 12, 30), at(15, 13), { status: "canceled" }),
];
assert.equal(nextUp([...skipped, kickoff], NOON)?.event.title, "Kickoff call");
assert.equal(nextUp(skipped, NOON), undefined);

// Past midnight, it's still the event that's on; a day or longer shows its dates
const late = event("Night shift", at(14, 22), at(15, 2));
assert.deepEqual(card([late], at(15, 1)), ["Night shift", "10:00 PM – 2:00 AM · ends in 1h"]);
const conference = event("Conference", at(14, 9), at(16, 17));
assert.deepEqual(card([conference]), ["Conference", "9/14–9/16 · ends in 29h"]);

// No title, and a long one: Navigate Calendar's title is cut to 30 characters, the card's isn't
const untitled = event("", at(15, 14), at(15, 15));
assert.equal(card([untitled])[0], "(No title)");
assert.equal(title([untitled]), "Next: (No title) · in 2h");
const wordy = event("Quarterly planning with the whole team", at(15, 14), at(15, 15));
assert.equal(card([wordy])[0], "Quarterly planning with the whole team");
assert.equal(title([wordy]), "Next: Quarterly planning with the w… · in 2h");

console.log("next-up: all tests passed");
