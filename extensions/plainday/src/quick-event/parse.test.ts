// Run with: npx tsx src/quick-event/parse.test.ts
import assert from "node:assert/strict";
import { parseQuickEvent } from "./parse";

// Thursday Sep 24 2026, 2:05 PM; the navigator has Tue Oct 6 selected
const now = new Date(2026, 8, 24, 14, 5);
const day = new Date(2026, 9, 6);
const p = (s: string) => parseQuickEvent(s, { now, day, defaultMinutes: 30 });
const hm = (d: Date) => `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;

type Check = (r: ReturnType<typeof p>) => void;
/** The title, start and end that `input` gives, with no location */
const reads = (input: string, title: string, start: string, end: string): [string, Check] => [
  input,
  (r) => {
    assert.equal(r.allDay, false);
    assert.equal(r.title, title);
    assert.equal(r.location, undefined);
    assert.equal(hm(r.start), start);
    assert.equal(hm(r.end), end);
  },
];
/** All day on the selected day, with the text kept whole as the title */
const staysTitle = (input: string): [string, Check] => [
  input,
  (r) => {
    assert.equal(r.allDay, true);
    assert.equal(r.title, input);
    assert.equal(hm(r.start), "10/6 0:00");
  },
];

const cases: [string, Check][] = [
  // Times with no colon
  reads("Lunch Nov 18 10-1030", "Lunch", "11/18 10:00", "11/18 10:30"),
  reads("Call 10-1030", "Call", "10/6 10:00", "10/6 10:30"),
  reads("Call 1130-1pm", "Call", "10/6 11:30", "10/6 13:00"),
  reads("Call tomorrow 130", "Call", "9/25 13:30", "9/25 14:00"),
  reads("Call tomorrow 1-130", "Call", "9/25 13:00", "9/25 13:30"),
  reads("Call tomorrow 1930-2030", "Call", "9/25 19:30", "9/25 20:30"),
  reads("Call 1030a", "Call", "10/6 10:30", "10/6 11:00"),
  reads("Call at 130", "Call", "10/6 13:30", "10/6 14:00"),
  reads("Call at 1030 with Dana", "Call with Dana", "10/6 10:30", "10/6 11:00"),
  reads("Call Nov 18 1030", "Call", "11/18 10:30", "11/18 11:00"),
  reads("Call 18 Nov 130-2", "Call", "11/18 13:30", "11/18 14:00"),
  reads("Call in 2 weeks 1030", "Call", "10/8 10:30", "10/8 11:00"),
  reads("Call from 1030 to 1130", "Call", "10/6 10:30", "10/6 11:30"),
  staysTitle("Room 130"),
  staysTitle("Budget 2026-2027"),
  staysTitle("Call 555-0134"),
  staysTitle("Pay $100-130"),
  [
    "Lunch at 130 Main St",
    (r) => {
      assert.equal(r.allDay, true);
      assert.equal(r.location, "130 Main St");
    },
  ],
  [
    "Call Nov 18 2027",
    (r) => {
      assert.equal(r.allDay, true);
      assert.equal(r.start.getFullYear(), 2027);
    },
  ],
  [
    "Lunch Fri 12:30-1:30 at Blossom /home",
    (r) => {
      assert.equal(r.title, "Lunch");
      assert.equal(r.location, "Blossom");
      assert.equal(r.calendarToken, "home");
      assert.equal(hm(r.start), "9/25 12:30");
      assert.equal(hm(r.end), "9/25 13:30");
    },
  ],
  [
    "Lunch at Blossom tomorrow 1pm",
    (r) => {
      assert.equal(r.title, "Lunch");
      assert.equal(r.location, "Blossom");
      assert.equal(hm(r.start), "9/25 13:00");
    },
  ],
  [
    "Call re: 2026 budget Tue 3pm",
    (r) => {
      assert.equal(r.title, "Call re: 2026 budget");
      assert.equal(hm(r.start), "9/29 15:00");
    },
  ],
  [
    "Coffee at 3 with Dana",
    (r) => {
      assert.equal(r.title, "Coffee with Dana");
      assert.equal(r.location, undefined);
      assert.equal(hm(r.start), "10/6 15:00"); // bare time → selected day, afternoon
    },
  ],
  [
    "Offsite Oct 5",
    (r) => {
      assert.equal(r.allDay, true);
      assert.equal(hm(r.start), "10/5 0:00");
    },
  ],
  [
    "Standup 9:30 for 15 min /work",
    (r) => {
      assert.equal(r.title, "Standup");
      assert.equal(r.calendarToken, "work");
      assert.equal(hm(r.start), "10/6 9:30");
      assert.equal(hm(r.end), "10/6 9:45");
    },
  ],
  ["Planning 3pm", (r) => assert.equal(hm(r.start), "10/6 15:00")],
  [
    "Dentist",
    (r) => {
      assert.equal(r.allDay, true);
      assert.equal(hm(r.start), "10/6 0:00");
      assert.ok(r.warnings.length > 0);
    },
  ],
  ["Pros and cons review Thu 2pm", (r) => assert.equal(r.title, "Pros and cons review")],
  // An am or pm only at the range's end goes for its start too (RAY-20)
  reads("Call tomorrow 6-7am", "Call", "9/25 6:00", "9/25 7:00"),
  reads("Call tomorrow 5-6am", "Call", "9/25 5:00", "9/25 6:00"),
  reads("Call tomorrow 11-12pm", "Call", "9/25 11:00", "9/25 12:00"),
  reads("Call tomorrow 10-1pm", "Call", "9/25 10:00", "9/25 13:00"),
  reads("Call tomorrow 9-10am", "Call", "9/25 9:00", "9/25 10:00"),
  reads("Call tomorrow 6-7pm", "Call", "9/25 18:00", "9/25 19:00"),
  reads("Call tomorrow 6am-7am", "Call", "9/25 6:00", "9/25 7:00"),
  reads("Call 6-7am", "Call", "10/6 6:00", "10/6 7:00"),
  reads("Party tomorrow 11-1am", "Party", "9/25 23:00", "9/26 1:00"),
  reads("Party tomorrow 11-12am", "Party", "9/25 23:00", "9/26 0:00"),
  reads("Shift tomorrow 6pm-7am", "Shift", "9/25 18:00", "9/26 7:00"),
  reads("Call tomorrow 10am-1", "Call", "9/25 10:00", "9/25 13:00"),
  reads("Lunch tomorrow at 12", "Lunch", "9/25 12:00", "9/25 12:30"),
  // "4p" and "9a" are times, with or without "at" (RAY-20)
  reads("Call 4p", "Call", "10/6 16:00", "10/6 16:30"),
  reads("Call at 4p", "Call", "10/6 16:00", "10/6 16:30"),
  reads("Call 9a", "Call", "10/6 9:00", "10/6 9:30"),
  reads("Call at 9a", "Call", "10/6 9:00", "10/6 9:30"),
  reads("Call 12:30p", "Call", "10/6 12:30", "10/6 13:00"),
  reads("Call tomorrow 3p", "Call", "9/25 15:00", "9/25 15:30"),
  reads("Call 4p-5p", "Call", "10/6 16:00", "10/6 17:00"),
  reads("Call 6-7a", "Call", "10/6 6:00", "10/6 7:00"),
  staysTitle("Room B4p"),
  staysTitle("Buy a 3pack"),
  staysTitle("Review p4"),
  staysTitle("Call 4"),
  staysTitle("Chapters 3-4"),
  staysTitle("Augusta 3 5"),
  ["Call /4p", (r) => assert.equal(r.calendarToken, "4p")],
  // A number right after a date is a time, never a year (RAY-58)
  reads("Lunch Nov 18 10-10:30", "Lunch", "11/18 10:00", "11/18 10:30"),
  reads("Lunch Nov 18 10", "Lunch", "11/18 10:00", "11/18 10:30"),
  reads("Lunch Nov 18, 10-10:30", "Lunch", "11/18 10:00", "11/18 10:30"),
  reads("Lunch Wed Nov 18 10-10:30", "Lunch", "11/18 10:00", "11/18 10:30"),
  reads("Lunch Nov 18 10-11am", "Lunch", "11/18 10:00", "11/18 11:00"),
  reads("Lunch Nov 18 10am-12", "Lunch", "11/18 10:00", "11/18 12:00"),
  reads("Lunch Nov 18 11-12pm", "Lunch", "11/18 11:00", "11/18 12:00"),
  reads("Lunch Nov 18 10 am", "Lunch", "11/18 10:00", "11/18 10:30"),
  reads("Lunch Nov 18 10:30", "Lunch", "11/18 10:30", "11/18 11:00"),
  reads("Lunch Nov 18 10a", "Lunch", "11/18 10:00", "11/18 10:30"),
  // The day first
  reads("Lunch 18 Nov 3pm", "Lunch", "11/18 15:00", "11/18 15:30"),
  reads("Lunch 18 Nov 10 am", "Lunch", "11/18 10:00", "11/18 10:30"),
  reads("Lunch 18 Nov 10-11am", "Lunch", "11/18 10:00", "11/18 11:00"),
  reads("Lunch 18 Nov 10-10:30", "Lunch", "11/18 10:00", "11/18 10:30"),
  reads("Lunch 18 Nov 3", "Lunch", "11/18 15:00", "11/18 15:30"),
  reads("Lunch at 3 Nov 18", "Lunch", "11/18 15:00", "11/18 15:30"),
  reads("Lunch 3pm-4 Nov 18", "Lunch", "11/18 15:00", "11/18 16:00"),
  reads("Lunch 12:30-1:30 Nov 18-20", "Lunch", "11/18 12:30", "11/18 13:30"),
  reads("Lunch 10-10:30 Nov 18", "Lunch", "11/18 10:00", "11/18 10:30"),
  reads("Lunch 10:30 Nov 18", "Lunch", "11/18 10:30", "11/18 11:00"),
  reads("Lunch 11/18 10-10:30", "Lunch", "11/18 10:00", "11/18 10:30"),
  reads("Lunch Nov 18 12", "Lunch", "11/18 12:00", "11/18 12:30"),
  reads("Call tomorrow 3-4", "Call", "9/25 15:00", "9/25 16:00"),
  reads("Call tomorrow 7-8", "Call", "9/25 7:00", "9/25 8:00"),
  reads("Call Fri 3", "Call", "9/25 15:00", "9/25 15:30"),
  reads("Call Nov 18 3-4pm", "Call", "11/18 15:00", "11/18 16:00"),
  ...["Lunch Nov 18 2027 10-10:30", "Lunch Nov 18 2027 at 10-10:30"].map((input): [string, Check] => [
    input,
    (r) => {
      assert.equal(r.title, "Lunch");
      assert.equal(r.start.getFullYear(), 2027);
      assert.equal(hm(r.start), "11/18 10:00");
      assert.equal(hm(r.end), "11/18 10:30");
    },
  ]),
  ...(
    [
      ["Offsite Nov 18 2027", "Offsite", 2027],
      ["Party Nov 18 10th anniversary", "Party 10th anniversary", 2026],
      ["Run Nov 18 2.5 miles", "Run 2.5 miles", 2026],
      ["Chapters 3-4 Nov 18", "Chapters 3-4", 2026],
      ["Deck 12 Nov 18", "Deck 12", 2026],
      ["Chapter 3 Nov 18 2027", "Chapter 3", 2027],
    ] as const
  ).map(([input, title, year]): [string, Check] => [
    input,
    (r) => {
      assert.equal(r.allDay, true);
      assert.equal(r.title, title);
      assert.equal(r.start.getFullYear(), year);
      assert.equal(hm(r.start), "11/18 0:00");
    },
  ]),
  [
    "Trip Oct 5-7",
    (r) => {
      assert.equal(r.allDay, true);
      assert.equal(hm(r.start), "10/5 0:00");
      assert.equal(hm(r.end), "10/7 0:00");
    },
  ],
  [
    "Retro 4-5pm /nope /also",
    (r) => {
      assert.equal(r.calendarToken, "nope");
      assert.equal(hm(r.start), "10/6 16:00");
      assert.equal(hm(r.end), "10/6 17:00");
      assert.ok(r.warnings.some((w) => w.includes("/also")));
    },
  ],
];

let failed = 0;
for (const [input, check] of cases) {
  const r = p(input);
  try {
    check(r);
    console.log("ok  ", input);
  } catch (e) {
    failed++;
    console.log(
      "FAIL",
      input,
      "→",
      JSON.stringify({ ...r, start: hm(r.start), end: hm(r.end) }),
      "\n     ",
      (e as Error).message,
    );
  }
}
process.exit(failed ? 1 : 0);
