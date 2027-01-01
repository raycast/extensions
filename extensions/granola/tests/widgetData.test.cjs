const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const utils = path.join(__dirname, "../src/utils");

/** Loads a module from src/utils, with `stubs` for some of its imports and the real files for ./meetings. */
function load(name, stubs = {}) {
  const exports = {};
  const file = fs.existsSync(path.join(utils, name + ".ts")) ? name + ".ts" : name + ".tsx";
  const js = ts.transpileModule(fs.readFileSync(path.join(utils, file), "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
    },
    fileName: file,
  }).outputText;
  const requireStub = (id) => {
    if (id in stubs) return stubs[id];
    if (id === "./meetings" || id === "./emailDomainUtils") return load(id.slice(2));
    return require(id);
  };
  vm.runInNewContext(js, { exports, require: requireStub, Date, AbortSignal });
  return exports;
}

const HOUR = 3_600_000;
const NOW = Date.now();

test("Meeting Prep's widget data says how far back its notes reach", async () => {
  const since = NOW - 30 * 24 * HOUR;
  const widgetData = load("widgetData", {
    "./meetingData": {
      RECENT_NOTES: {},
      WIDGET_NOTES: {},
      loadCalendarEvents: async () => [
        {
          id: "next",
          summary: "Intro",
          start: { dateTime: new Date(NOW + HOUR).toISOString() },
          end: { dateTime: new Date(NOW + 2 * HOUR).toISOString() },
          attendees: [{ email: "me@acme.com", self: true }, { email: "elena@client.io" }],
        },
      ],
      // Not every note loaded: the oldest is from 30 days ago.
      loadMeetingHistory: async () => ({ records: [], since }),
      loadSelfEmail: async () => "me@acme.com",
    },
  });
  const data = await widgetData.loadPrepMeetings();
  assert.equal(data.historySince, since);
  assert.equal(data.meetings[0].attendees[0].meetingCount, 0);
});

test("no earlier note is only called a first meeting when every note was loaded", () => {
  const format = load("format", {
    "@raycast/api": { Icon: {}, Image: { Mask: {} }, open: () => {} },
    "@raycast/utils": { getFavicon: () => ({}) },
  });
  const complete = format.noHistoryLabel(undefined);
  assert.equal(complete.text, "First meeting");
  assert.equal(complete.isFirst, true);

  const since = new Date(2026, 9, 12).getTime();
  const partial = format.noHistoryLabel(since);
  assert.equal(partial.isFirst, false);
  assert.equal(partial.text, `No notes since ${format.formatDay(since)}`);
  assert.match(partial.tooltip, /as far back as your notes loaded/);
});

/** Loads widgetData with Talk Time's notes and transcripts replaced. */
function talkTimeData(records, result) {
  return load("widgetData", {
    "./meetingData": {
      RECENT_NOTES: {},
      WIDGET_NOTES: {},
      loadMeetingRecords: async () => records,
      loadTalkTimes: async () => result,
    },
  });
}
const calls = (count) =>
  Array.from({ length: count }, (_, i) => ({
    id: `call-${i}`,
    title: `Call ${i}`,
    createdAt: new Date(NOW - (i + 1) * HOUR).toISOString(),
    people: [],
  }));
const share = { mineMs: 10 * 60_000, othersMs: 20 * 60_000 };

test("Talk Time fails visibly when no transcript loaded, rather than saying there were no calls", async () => {
  const timedOut = talkTimeData(calls(3), { byNote: {}, failed: 3, error: new Error("Granola request timed out") });
  await assert.rejects(timedOut.loadTalkTimeCard(), /timed out/);
  // One in-person note loaded and two didn't: still no calls to show, so the run fails and the card
  // kept from the last run stays up, rather than being replaced by "no calls".
  const partial = talkTimeData(calls(3), { byNote: { "call-0": { mineMs: 60_000, othersMs: 0 } }, failed: 2 });
  await assert.rejects(partial.loadTalkTimeCard(), /timed out/);
  // With calls to show, the ones that didn't load are only noted.
  const someCalls = talkTimeData(calls(3), { byNote: { "call-0": share }, failed: 2 });
  const card = await someCalls.loadTalkTimeCard();
  assert.equal(card.meetings.length, 1);
  assert.equal(card.failed, 2);
});

test("Talk Time says when it looked at only the newest calls of the week", async () => {
  const byNote = (records) => Object.fromEntries(records.map((record) => [record.id, share]));
  const few = calls(5);
  assert.equal((await talkTimeData(few, { byNote: byNote(few), failed: 0 }).loadTalkTimeCard()).wholeWeek, true);
  const many = calls(20);
  const card = await talkTimeData(many, { byNote: byNote(many), failed: 0 }).loadTalkTimeCard();
  assert.equal(card.wholeWeek, false);
  assert.equal(card.meetings.length, 8);
});

test("a widget action that can't open a command shows why instead of failing", async () => {
  const toasts = [];
  const widget = load("widget", {
    "@raycast/api": {
      Action: () => null,
      Clipboard: {},
      Icon: {},
      Keyboard: { Shortcut: { Common: {} } },
      LaunchType: { UserInitiated: "userInitiated" },
      launchCommand: async () => {
        throw new Error("No enabled command");
      },
      showHUD: async () => {},
      Widget: {},
    },
    "@raycast/utils": {
      showFailureToast: async (error, options) => toasts.push([options.title, error.message]),
      useCachedPromise: () => ({}),
    },
    "./diagnostics": {},
    "./getAccessToken": { SignInRequired: class extends Error {} },
    "./granolaFetch": { GranolaRequestError: class extends Error {} },
    "./meetingData": { widgetAccountKey: () => "" },
  });
  await widget.openCommand("meeting-prep");
  assert.deepEqual(toasts, [["Couldn't open the Granola command", "No enabled command"]]);
});

test("how long ago stays right across a daylight saving change", () => {
  const zone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    const format = load("format", {
      "@raycast/api": { Icon: {}, Image: { Mask: {} }, open: () => {} },
      "@raycast/utils": { getFavicon: () => ({}) },
    });
    // Clocks went forward on Sunday 8 March 2026, so that day was 23 hours long.
    const monday = new Date(2026, 2, 9, 10).getTime();
    assert.equal(format.formatAgo(new Date(2026, 2, 8, 10).getTime(), monday), "Yesterday");
    assert.equal(format.formatAgo(new Date(2026, 2, 6, 10).getTime(), monday), "3d ago");
    assert.equal(format.formatSince(new Date(2026, 2, 8, 10).getTime(), monday), "yesterday");
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});
