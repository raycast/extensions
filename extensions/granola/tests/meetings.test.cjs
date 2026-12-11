const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const root = path.join(__dirname, "../src/utils");
function load(name) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(path.join(root, name + ".ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(js, {
    exports,
    require: (id) => (id === "./emailDomainUtils" ? load("emailDomainUtils") : require(id)),
    Date,
  });
  return exports;
}
const m = load("meetings");
// Arrays made inside the sandbox have its prototypes, so compare plain copies.
const plain = (value) => JSON.parse(JSON.stringify(value));

const HOUR = 3_600_000;
const iso = (ms) => new Date(ms).toISOString();
// A fixed Wednesday at noon, local time.
const NOW = new Date(2026, 11, 2, 12, 0, 0).getTime();

function event(overrides = {}) {
  return {
    id: "e1",
    summary: "Design review",
    start: { dateTime: iso(NOW + HOUR) },
    end: { dateTime: iso(NOW + 2 * HOUR) },
    attendees: [
      { email: "me@acme.com", self: true, responseStatus: "accepted" },
      { email: "Dana@Client.io", displayName: "Dana Scully" },
    ],
    ...overrides,
  };
}

function record(overrides = {}) {
  return { id: "n1", title: "Kickoff", createdAt: iso(NOW - 24 * HOUR), people: [], ...overrides };
}

test("toMeetings keeps timed meetings with others and drops the rest", () => {
  const meetings = m.toMeetings(
    [
      event(),
      event({ id: "solo", summary: "Lunch", attendees: [{ email: "me@acme.com", self: true }] }),
      event({ id: "allday", start: { date: "2026-12-03" }, end: { date: "2026-12-04" } }),
      event({ id: "focus", eventType: "focusTime" }),
      event({ id: "cancelled", status: "cancelled" }),
      event({
        id: "declined",
        attendees: [{ email: "me@acme.com", self: true, responseStatus: "declined" }, { email: "x@y.com" }],
      }),
      event({ id: "room", summary: "Room only", attendees: [{ email: "room@acme.com", resource: true }] }),
    ],
    { selfEmail: "me@acme.com" },
  );
  assert.deepEqual(plain(meetings.map((meeting) => meeting.id)), ["e1"]);
  assert.deepEqual(plain(meetings[0].attendees), [{ email: "dana@client.io", name: "Dana Scully" }]);
});

test("toMeetings includes solo events when asked, and collapses duplicate calendars", () => {
  const solo = event({ id: "solo", summary: "Lunch", attendees: [] });
  assert.equal(m.toMeetings([solo], { includeSolo: true }).length, 1);
  assert.equal(m.toMeetings([event(), event({ id: "copy" })]).length, 1);
});

test("prepMeetings keeps a solo event a widget asked for, in start order", () => {
  // Next Meeting with "Include events without other people": a solo block at 1pm, a call at 2pm.
  const solo = event({
    id: "solo",
    summary: "Write report",
    start: { dateTime: iso(NOW + HOUR) },
    end: { dateTime: iso(NOW + 2 * HOUR) },
    attendees: [{ email: "me@acme.com", self: true }],
  });
  const call = event({ id: "call", start: { dateTime: iso(NOW + 2 * HOUR) }, end: { dateTime: iso(NOW + 3 * HOUR) } });
  const options = { selfEmail: "me@acme.com", now: NOW, days: 7 };
  assert.deepEqual(plain(m.prepMeetings([solo, call], options).map((x) => x.id)), ["call"]);
  const asked = m.prepMeetings([solo, call], { ...options, eventId: "solo" });
  assert.deepEqual(plain(asked.map((x) => x.id)), ["solo", "call"]);
  // What the command opens on: the requested meeting, not the next one with others.
  assert.equal(asked.find((x) => x.id === "solo") ?? m.focusMeeting(asked, NOW), asked[0]);
  // An unknown or past event isn't added.
  assert.equal(m.prepMeetings([solo, call], { ...options, eventId: "gone" }).length, 1);
  const ended = event({ id: "ended", start: { dateTime: iso(NOW - 3 * HOUR) }, end: { dateTime: iso(NOW - HOUR) } });
  assert.equal(m.prepMeetings([ended, call], { ...options, eventId: "ended" }).length, 1);
});

test("the same meeting on two calendars keeps the copy with the guests, whichever comes first", () => {
  const full = event({ id: "full", hangoutLink: "https://meet.google.com/abc-defg-hij" });
  // A busy block a calendar-sync tool copied to another calendar: same title and time, no guests.
  const busy = event({ id: "busy", attendees: [{ email: "me@acme.com", self: true }], hangoutLink: undefined });
  for (const events of [
    [busy, full],
    [full, busy],
  ]) {
    const [meeting] = m.toMeetings(events, { selfEmail: "me@acme.com", includeSolo: true });
    assert.equal(meeting.id, "full");
    assert.equal(meeting.attendees.length, 1);
    assert.equal(meeting.callUrl, "https://meet.google.com/abc-defg-hij");
  }
  // Copies with the same guests, only one with the call link: the link is kept either way.
  const noLink = event({ id: "no-link", hangoutLink: undefined });
  for (const events of [
    [noLink, full],
    [full, noLink],
  ]) {
    const [meeting] = m.toMeetings(events, { selfEmail: "me@acme.com" });
    assert.equal(meeting.callUrl, "https://meet.google.com/abc-defg-hij");
  }
});

test("a timed event spanning days isn't a meeting", () => {
  const offsite = event({
    id: "offsite",
    summary: "Offsite",
    start: { dateTime: iso(NOW - 24 * HOUR) },
    end: { dateTime: iso(NOW + 30 * HOUR) },
  });
  const workshop = event({ id: "workshop", start: { dateTime: iso(NOW) }, end: { dateTime: iso(NOW + 8 * HOUR) } });
  const ids = m.toMeetings([offsite, workshop], { selfEmail: "me@acme.com" }).map((meeting) => meeting.id);
  assert.deepEqual(plain(ids), ["workshop"]);
});

test("a meeting that's still on doesn't hide the next call", () => {
  const offsite = { id: "offsite", start: NOW - 5 * HOUR, end: NOW + 3 * HOUR };
  const call = { id: "call", start: NOW + 2 * HOUR, end: NOW + 2.5 * HOUR };
  const meetings = [offsite, call];
  assert.equal(m.focusMeeting(meetings, NOW).id, "offsite", "nothing else is about to start");
  assert.equal(m.focusMeeting(meetings, call.start - 9 * 60_000).id, "call", "the call starts in 9 minutes");
  assert.equal(m.focusMeeting(meetings, call.start + 60_000).id, "call", "the call started last");
  assert.equal(m.focusMeeting(meetings, call.end + 60_000).id, "offsite", "back to the offsite after the call");
  assert.equal(m.focusMeeting([call], NOW).id, "call", "with nothing on, the next meeting");
  assert.equal(m.focusMeeting([offsite], NOW + 4 * HOUR), undefined);
});

test("callUrl finds Meet, conference links and call links in descriptions", () => {
  assert.equal(m.callUrl({ hangoutLink: "https://meet.google.com/abc" }), "https://meet.google.com/abc");
  assert.equal(
    m.callUrl({
      conferenceData: {
        entryPoints: [
          { entryPointType: "phone", uri: "tel:1" },
          { entryPointType: "video", uri: "https://x.zoom.us/j/1" },
        ],
      },
    }),
    "https://x.zoom.us/j/1",
  );
  assert.equal(
    m.callUrl({ description: 'Join: <a href="https://acme.zoom.us/j/123?pwd=a&amp;b=1">here</a>' }),
    "https://acme.zoom.us/j/123?pwd=a&b=1",
  );
  assert.equal(m.callUrl({ location: "Room 4" }), undefined);
});

test("focusMeeting picks the meeting on now, else the next one", () => {
  const meetings = [
    { start: NOW - HOUR, end: NOW - 1 },
    { start: NOW - 10, end: NOW + HOUR },
    { start: NOW + HOUR, end: NOW + 2 * HOUR },
  ];
  assert.equal(m.focusMeeting(meetings, NOW), meetings[1]);
  assert.equal(m.focusMeeting(meetings, NOW + HOUR), meetings[2]);
  assert.equal(m.focusMeeting(meetings, NOW + 3 * HOUR), undefined);
});

test("you aren't one of the people on a note, even under another calendar address", () => {
  const record = m.toMeetingRecord({
    id: "n",
    title: "Sync",
    created_at: iso(NOW),
    people: null,
    google_calendar_event: {
      id: "e",
      start: { dateTime: iso(NOW) },
      end: { dateTime: iso(NOW + HOUR) },
      attendees: [
        { email: "me.alias@acme.com", self: true },
        { email: "dana@client.io", displayName: "Dana" },
      ],
    },
  });
  assert.deepEqual(plain(record.people.map((person) => person.email)), ["dana@client.io"]);
});

test("toMeetingRecord merges enriched people with calendar attendees", () => {
  const doc = {
    id: "d1",
    title: "Kickoff",
    created_at: iso(NOW),
    people: {
      creator: { name: "Me", email: "me@acme.com" },
      attendees: [
        {
          email: "dana@client.io",
          details: {
            person: { name: { fullName: "Dana Scully" }, avatar: "https://img/d.png", employment: { title: "CTO" } },
            company: { name: "Client" },
          },
        },
        "not a person",
      ],
    },
    google_calendar_event: {
      id: "ev",
      recurringEventId: "series",
      start: { dateTime: iso(NOW) },
      end: { dateTime: iso(NOW + HOUR) },
      attendees: [
        { email: "DANA@client.io", displayName: "Dana" },
        { email: "lee@client.io" },
        { email: "r@x", resource: true },
      ],
    },
  };
  const result = m.toMeetingRecord(doc);
  assert.equal(result.start, NOW);
  assert.equal(result.end, NOW + HOUR);
  assert.equal(result.recurringEventId, "series");
  const dana = result.people.find((p) => p.email === "dana@client.io");
  assert.equal(dana.name, "Dana Scully");
  assert.equal(dana.company, "Client");
  assert.equal(dana.jobTitle, "CTO");
  assert.deepEqual(plain(result.people.map((p) => p.email).sort()), ["dana@client.io", "lee@client.io", "me@acme.com"]);
});

test("buildPeopleIndex counts meetings and remembers the latest, leaving you out", () => {
  const dana = { email: "dana@client.io", name: "Dana" };
  const me = { email: "me@acme.com", name: "Me" };
  const index = m.buildPeopleIndex(
    [
      record({ id: "old", title: "Old", start: NOW - 72 * HOUR, people: [me, dana] }),
      record({ id: "new", title: "New", start: NOW - 24 * HOUR, people: [me, dana] }),
    ],
    "ME@acme.com",
  );
  assert.equal(index.has("me@acme.com"), false);
  const history = index.get("dana@client.io");
  assert.equal(history.meetingCount, 2);
  assert.equal(history.lastMeeting.id, "new");
  assert.equal(history.firstMet, NOW - 72 * HOUR);
});

test("earlierNotes leaves out the meeting's own note and future notes", () => {
  const guest = { email: "new@client.io", name: "New Guest" };
  const dana = { email: "dana@client.io", name: "Dana" };
  // A call that started a minute ago, with its note already open.
  const meeting = { id: "ev", title: "Intro call", start: NOW - 60_000 };
  const records = [
    record({ id: "own", title: "Intro call", eventId: "ev", start: NOW - 60_000, people: [guest, dana] }),
    record({ id: "later", title: "Follow-up", start: NOW + 24 * HOUR, people: [guest] }),
    record({ id: "past", title: "Pricing", start: NOW - 48 * HOUR, people: [dana] }),
  ];
  assert.deepEqual(plain(m.earlierNotes(records, meeting, NOW).map((r) => r.id)), ["past"]);
  const index = m.buildPeopleIndex(m.earlierNotes(records, meeting, NOW), "me@acme.com");
  assert.equal(index.has("new@client.io"), false, "a new guest stays a first meeting");
  assert.equal(index.get("dana@client.io").meetingCount, 1);
  assert.equal(index.get("dana@client.io").lastMeeting.id, "past");
});

test("teammates are your work domain only, and never everyone", () => {
  assert.equal(m.teammateDomain("me@acme.com"), "acme.com");
  assert.equal(m.teammateDomain("me@gmail.com"), undefined);
  const people = [{ email: "a@acme.com" }, { email: "b@client.io" }];
  assert.deepEqual(m.withoutTeammates(people, "acme.com", true), [{ email: "b@client.io" }]);
  assert.deepEqual(m.withoutTeammates(people, "acme.com", false), people);
  const internal = [{ email: "a@acme.com" }, { email: "c@acme.com" }];
  assert.deepEqual(m.withoutTeammates(internal, "acme.com", true), internal);
});

test("findNoteForMeeting matches by event, then by title near the start", () => {
  const meeting = { id: "ev", title: "Design Review", start: NOW };
  const byEvent = record({ id: "a", eventId: "ev", start: NOW });
  const byTitle = record({ id: "b", title: "design review", createdAt: iso(NOW - HOUR) });
  const tooFar = record({ id: "c", title: "Design Review", createdAt: iso(NOW - 48 * HOUR) });
  assert.equal(m.findNoteForMeeting([byTitle, byEvent], meeting).id, "a");
  assert.equal(m.findNoteForMeeting([tooFar, byTitle], meeting).id, "b");
  assert.equal(m.findNoteForMeeting([tooFar], meeting), undefined);
});

test("a note made for another event isn't taken by title for a meeting with the same name", () => {
  const dana = { email: "dana@client.io", name: "Dana" };
  // Two standups this morning: the 9:00 one has its note, the 11:30 one hasn't started.
  const early = record({
    id: "early-note",
    title: "Standup",
    eventId: "early",
    start: NOW - 3 * HOUR,
    end: NOW - 2.75 * HOUR,
    people: [dana],
  });
  const later = { id: "later", title: "Standup", start: NOW + 0.5 * HOUR, end: NOW + HOUR, attendees: [dana] };
  assert.equal(m.findNoteForMeeting([early], later), undefined, "the 11:30 standup has no note yet");
  // So the 9:00 note is history for it, and This Week counts the 9:00 standup as done.
  assert.deepEqual(plain(m.earlierNotes([early], later, NOW).map((r) => r.id)), ["early-note"]);
  assert.equal(m.computeWeekStats({ records: [early], meetings: [later], now: NOW, weekStartsOn: 1 }).meetingsDone, 1);
  // A note without an event, or for this meeting's copy on another calendar, still matches by title.
  const untimed = record({ id: "untimed", title: "Standup", createdAt: iso(NOW - 0.4 * HOUR) });
  assert.equal(m.findNoteForMeeting([untimed], later).id, "untimed");
  const copy = record({ id: "copy", title: "Standup", eventId: "other-calendar", start: later.start });
  assert.equal(m.findNoteForMeeting([copy], later).id, "copy");
});

test("untitled events and notes are never matched by their placeholder title", () => {
  const dana = { email: "dana@client.io", name: "Dana" };
  // A calendar event with no summary at 1pm, and an unrelated untitled note from 10am.
  const [meeting] = m.toMeetings([event({ summary: undefined })], { selfEmail: "me@acme.com" });
  assert.equal(meeting.title, m.UNTITLED);
  const adHoc = m.toMeetingRecord({ id: "adhoc", title: null, created_at: iso(NOW - 2 * HOUR), people: null });
  const granolaDefault = record({ id: "default", title: "New note", createdAt: iso(NOW - 3 * HOUR) });
  const records = [adHoc, granolaDefault];
  // Open Note in Granola: no note for this meeting yet.
  assert.equal(m.findNoteForMeeting(records, meeting), undefined);
  // This Week: the meeting is still ahead, not done.
  const stats = m.computeWeekStats({ records, meetings: [meeting], now: NOW, weekStartsOn: 1 });
  assert.equal(stats.meetingsAhead, 1);
  // Meeting Prep: untitled notes aren't "Earlier in This Series", and don't relate without people.
  const withDana = record({ id: "dana", title: m.UNTITLED, start: NOW - 24 * HOUR, people: [dana] });
  const related = m.relatedNotes([...records, withDana], meeting, { now: NOW, selfEmail: "me@acme.com" });
  assert.deepEqual(plain(related.map((note) => [note.record.id, note.sameSeries])), [["dana", false]]);
  // Real titles still match, in any case.
  assert.equal(m.sameTitle("Design Review", " design review "), true);
  assert.equal(m.sameTitle("New Note", "new note"), false);
});

test("relatedNotes puts the series first and ignores teammates and future notes", () => {
  const dana = { email: "dana@client.io", name: "Dana" };
  const pat = { email: "pat@acme.com", name: "Pat" };
  const meeting = { id: "ev", title: "Weekly", start: NOW + HOUR, attendees: [dana, pat], recurringEventId: "s" };
  const records = [
    record({ id: "series", title: "Weekly sync", recurringEventId: "s", start: NOW - 7 * 24 * HOUR, people: [pat] }),
    record({ id: "dana", title: "Pricing", start: NOW - 2 * 24 * HOUR, people: [dana] }),
    record({ id: "pat-only", title: "1:1", start: NOW - 24 * HOUR, people: [pat] }),
    record({ id: "future", title: "Pricing 2", start: NOW + 5 * HOUR, people: [dana] }),
  ];
  const related = m.relatedNotes(records, meeting, { now: NOW, domain: "acme.com", selfEmail: "me@acme.com" });
  assert.deepEqual(plain(related.map((note) => note.record.id)), ["series", "dana"]);
  assert.equal(related[0].sameSeries, true);
});

test("weekBounds starts on Monday or Sunday", () => {
  const monday = m.weekBounds(NOW, 1);
  assert.equal(new Date(monday.start).getDay(), 1);
  assert.equal(monday.end - monday.start, 7 * 24 * HOUR);
  assert.ok(monday.start <= NOW && NOW < monday.end);
  assert.equal(new Date(m.weekBounds(NOW, 0).start).getDay(), 0);
});

test("computeWeekStats counts done and upcoming meetings, hours and people", () => {
  const dana = { email: "dana@client.io", name: "Dana" };
  const lee = { email: "lee@client.io", name: "Lee" };
  const pat = { email: "pat@acme.com", name: "Pat" };
  const me = { email: "me@acme.com", name: "Me" };
  const records = [
    // Monday: an hour with Dana and Pat.
    record({ id: "mon", start: NOW - 48 * HOUR, end: NOW - 47 * HOUR, people: [me, dana, pat] }),
    // This morning, no calendar times: counted, but not in the hours.
    record({ id: "today", createdAt: iso(NOW - 2 * HOUR), people: [me, lee] }),
    // Last month with Dana, so Dana isn't new this week.
    record({ id: "old", start: NOW - 30 * 24 * HOUR, end: NOW - 30 * 24 * HOUR + HOUR, people: [me, dana] }),
  ];
  const meetings = [
    { id: "later", title: "Later", start: NOW + HOUR, end: NOW + 2.5 * HOUR, attendees: [dana] },
    { id: "next-week", title: "Far", start: NOW + 10 * 24 * HOUR, end: NOW + 10 * 24 * HOUR + HOUR, attendees: [] },
  ];
  const stats = m.computeWeekStats({ records, meetings, now: NOW, weekStartsOn: 1, selfEmail: "me@acme.com" });
  assert.equal(stats.meetingsDone, 2);
  assert.equal(stats.meetingsAhead, 1);
  assert.equal(stats.hoursDone, 1);
  assert.equal(stats.hoursAhead, 1.5);
  assert.equal(stats.untimedNotes, 1);
  assert.equal(stats.people, 3);
  assert.equal(stats.newPeople, 2);

  const outside = m.computeWeekStats({
    records,
    meetings,
    now: NOW,
    weekStartsOn: 1,
    selfEmail: "me@acme.com",
    hideDomain: "acme.com",
  });
  assert.equal(outside.people, 2);
});

test("This Week counts meetings from the calendar, with or without a note, and notes from unscheduled ones", () => {
  const dana = { email: "dana@client.io", name: "Dana" };
  const lee = { email: "lee@client.io", name: "Lee" };
  const me = { email: "me@acme.com", name: "Me" };
  // Monday: a meeting with Dana you took no notes in, and one with Lee you did.
  const noNote = { id: "no-note", title: "Pricing", start: NOW - 48 * HOUR, end: NOW - 47 * HOUR, attendees: [dana] };
  const noted = { id: "noted", title: "Demo", start: NOW - 46 * HOUR, end: NOW - 45.5 * HOUR, attendees: [lee] };
  const later = { id: "later", title: "Review", start: NOW + HOUR, end: NOW + 2 * HOUR, attendees: [dana] };
  const records = [
    record({ id: "demo-note", title: "Demo", eventId: "noted", start: noted.start, end: noted.end, people: [me, lee] }),
    // A call this morning that wasn't on the calendar.
    record({ id: "adhoc", title: "Quick call", start: NOW - 3 * HOUR, end: NOW - 2.75 * HOUR, people: [me, dana] }),
  ];
  const stats = m.computeWeekStats({
    records,
    meetings: [noNote, noted, later],
    now: NOW,
    weekStartsOn: 1,
    selfEmail: "me@acme.com",
  });
  assert.equal(stats.meetingsDone, 3, "both calendar meetings, plus the unscheduled call, the noted one counted once");
  assert.equal(stats.meetingsAhead, 1);
  assert.equal(stats.hoursDone, 1 + 0.5 + 0.25);
  assert.equal(stats.hoursAhead, 1);
  assert.equal(stats.people, 2, "Dana from the meeting without a note, and Lee");
});

test("someone first met this week in a meeting without a note counts as new", () => {
  const dana = { email: "dana@client.io", name: "Dana" };
  const lee = { email: "lee@client.io", name: "Lee" };
  const kim = { email: "kim@client.io", name: "Kim" };
  // This week, no notes taken: a first meeting with Dana, and Lee and Kim again.
  const intro = {
    id: "intro",
    title: "Intro",
    start: NOW - 3 * HOUR,
    end: NOW - 2 * HOUR,
    attendees: [dana, lee, kim],
  };
  // Last week: a meeting with Lee on the calendar, and a note with Kim.
  const lastWeek = {
    id: "last",
    title: "Sync",
    start: NOW - 7 * 24 * HOUR,
    end: NOW - 7 * 24 * HOUR + HOUR,
    attendees: [lee],
  };
  const kimNote = record({ id: "kim", start: NOW - 8 * 24 * HOUR, end: NOW - 8 * 24 * HOUR + HOUR, people: [kim] });
  const stats = m.computeWeekStats({ records: [kimNote], meetings: [lastWeek, intro], now: NOW, weekStartsOn: 1 });
  assert.equal(stats.people, 3);
  assert.equal(stats.newPeople, 1, "only Dana: Lee was on last week's calendar, Kim in last week's note");
});

test("This Week counts a meeting once however many notes it has, and no days-long note as hours", () => {
  const call = { id: "call", title: "Call", start: NOW - 3 * HOUR, end: NOW - 2 * HOUR, attendees: [] };
  const notes = [
    record({ id: "first", title: "Call", eventId: "call", start: call.start, end: call.end }),
    record({ id: "second", title: "Call", eventId: "call", start: call.start, end: call.end }),
    // A note from an offsite entered with times, Monday 9:00 to Thursday: the event isn't a meeting.
    record({ id: "offsite", title: "Offsite", start: NOW - 51 * HOUR, end: NOW + 29 * HOUR }),
  ];
  const stats = m.computeWeekStats({ records: notes, meetings: [call], now: NOW, weekStartsOn: 1 });
  assert.equal(stats.meetingsDone, 2, "the call once, and the offsite note");
  assert.equal(stats.hoursDone, 1, "only the call's hour");
  assert.equal(stats.untimedNotes, 1);
});

test("the rest of a meeting that's on now stays in the hours once it has a note", () => {
  // An hour-long call started 15 minutes ago, and its note is open.
  const call = { id: "call", title: "Call", start: NOW - 0.25 * HOUR, end: NOW + 0.75 * HOUR, attendees: [] };
  const note = record({ id: "call-note", title: "Call", eventId: "call", start: call.start, end: call.end });
  const stats = m.computeWeekStats({ records: [note], meetings: [call], now: NOW, weekStartsOn: 1 });
  assert.equal(stats.meetingsDone, 1);
  assert.equal(stats.meetingsAhead, 0, "it counts as done, not ahead");
  assert.equal(stats.hoursDone, 0.25);
  assert.equal(stats.hoursAhead, 0.75, "the 45 minutes left are still scheduled");
});

test("New People says how far back it looked, and gives no count when it can't tell", () => {
  const me = { email: "me@acme.com", name: "Me" };
  const client = { email: "client@bigco.com", name: "Client" };
  // A busy week: the notes that loaded reach back 12 weeks. The client was last met 5 months ago,
  // before that, so their meeting this week looks like a first.
  const records = [record({ id: "today", start: NOW - 2 * HOUR, end: NOW - HOUR, people: [me, client] })];
  const base = { records, meetings: [], now: NOW, weekStartsOn: 1, selfEmail: "me@acme.com" };
  const twelveWeeksAgo = NOW - 12 * 7 * 24 * HOUR;
  const cutShort = m.computeWeekStats({ ...base, historySince: twelveWeeksAgo });
  assert.equal(cutShort.newPeople, 1);
  assert.equal(cutShort.newPeopleSince, twelveWeeksAgo, "the card can say: new since 12 weeks ago");
  // Every note loaded: new means new.
  const complete = m.computeWeekStats(base);
  assert.equal(complete.newPeople, 1);
  assert.equal(complete.newPeopleSince, undefined);
  // The notes don't even reach the start of the week: nobody can be told apart as new.
  const tooShort = m.computeWeekStats({ ...base, historySince: NOW - 24 * HOUR });
  assert.equal(tooShort.newPeople, undefined);
  assert.equal(tooShort.people, 1, "the other counts don't depend on history");
});

test("talk time is kept only once the transcript has gone quiet after the meeting", () => {
  const MIN = 60_000;
  const at = (h, m = 0) => new Date(2026, 11, 2, h, m).getTime();
  const spoken = (h, m) => [{ start_timestamp: iso(at(h, m) - MIN), end_timestamp: iso(at(h, m)), source: "system" }];
  // A 3-hour workshop without a calendar event, its note created at 9:00, still talking at 11:14.
  const workshop = record({ createdAt: iso(at(9)) });
  assert.equal(m.lastSpokenAt(spoken(11, 14)), at(11, 14));
  assert.equal(m.talkTimeSettled(workshop, at(11, 14), at(11, 15)), false);
  assert.equal(m.talkTimeSettled(workshop, at(12, 0), at(12, 45)), true);
  // A call booked until 10:00 that runs to 10:40.
  const call = record({ createdAt: iso(at(9)), start: at(9), end: at(10) });
  assert.equal(m.talkTimeSettled(call, at(10, 9), at(10, 10)), false, "still talking past the booked end");
  assert.equal(m.talkTimeSettled(call, at(10, 40), at(10, 50)), false, "only just quiet");
  assert.equal(m.talkTimeSettled(call, at(10, 40), at(11, 11)), true);
  // Quiet, but the meeting isn't due to end yet: a break, not the end.
  const long = record({ createdAt: iso(at(9)), start: at(9), end: at(13) });
  assert.equal(m.talkTimeSettled(long, at(10), at(11)), false);
  // No transcript yet: not kept until the note is a day old.
  assert.equal(m.lastSpokenAt([]), undefined);
  assert.equal(m.talkTimeSettled(call, undefined, at(11)), false);
  assert.equal(m.talkTimeSettled(call, undefined, at(10) + 25 * 60 * MIN), true);
});

test("talkTime splits microphone from system audio and skips bad segments", () => {
  const at = (s) => iso(NOW + s * 1000);
  const talk = m.talkTime([
    { source: "microphone", start_timestamp: at(0), end_timestamp: at(30) },
    { source: "system", start_timestamp: at(30), end_timestamp: at(120) },
    { source: "system", start_timestamp: at(120), end_timestamp: at(100) },
    { source: "microphone", start_timestamp: "nope", end_timestamp: at(5) },
    { source: "other", start_timestamp: at(0), end_timestamp: at(10) },
  ]);
  assert.deepEqual(plain(talk), { mineMs: 30_000, othersMs: 90_000 });
  assert.equal(m.talkShare(talk), 0.25);
  assert.equal(m.talkShare({ mineMs: 120_000, othersMs: 0 }), undefined);
  assert.equal(m.talkShare({ mineMs: 10_000, othersMs: 20_000 }), undefined);
});
