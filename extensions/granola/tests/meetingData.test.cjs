const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const utils = path.join(__dirname, "../src/utils");

function transpile(name) {
  return ts.transpileModule(fs.readFileSync(path.join(utils, name + ".ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
}

function run(js, globals, requireStub) {
  const exports = {};
  vm.runInNewContext(js, { exports, require: requireStub, ...globals });
  return exports;
}

/** A clock that only moves when a test moves it, so time budgets don't take real time. */
function fakeClock(start) {
  const clock = { now: start };
  class FakeDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [clock.now]));
    }
    static now() {
      return clock.now;
    }
  }
  clock.Date = FakeDate;
  return clock;
}

class SignInRefreshed extends Error {
  constructor() {
    super("Granola sign-in refreshed. Run the command again; this request was not retried.");
    this.name = "SignInRefreshed";
  }
}

class GranolaRequestError extends Error {
  constructor(status, endpoint) {
    super(`Granola ${endpoint}: HTTP ${status}`);
    this.status = status;
  }
}

/**
 * Loads meetingData.ts with its support folder in a temp dir, a fake clock, and the Granola API
 * replaced by `api`. Returns the module, the clock and the folder.
 */
function loadMeetingData(api = {}, { start = new Date(2026, 11, 2, 12).getTime() } = {}) {
  const supportPath = fs.mkdtempSync(path.join(os.tmpdir(), "granola-widgets-"));
  const clock = fakeClock(start);
  const globals = { Date: clock.Date, AbortSignal, process, console };
  const meetings = run(transpile("meetings"), globals, (id) =>
    id === "./emailDomainUtils" ? run(transpile("emailDomainUtils"), globals, require) : require(id),
  );
  const stubs = {
    "@raycast/api": { environment: { supportPath, isDevelopment: false } },
    "./meetings": meetings,
    "./getAccessToken": { __esModule: true, default: api.getAccessToken ?? (async () => "token") },
    "./getUserInfo": { __esModule: true, default: async () => ({ email: "me@acme.com" }) },
    "./fetchData": {
      requestDocumentsPage: api.requestDocumentsPage ?? (async () => []),
      requestTranscriptSegments: api.requestTranscriptSegments ?? (async () => []),
    },
    "./granolaFetch": {
      granolaFetch: api.granolaFetch ?? (async () => new Response("[]")),
      GranolaRequestError,
      SignInRefreshed,
    },
    // Waiting moves the fake clock instead of taking real time.
    "node:timers/promises": {
      setTimeout: async (ms) => {
        clock.now += ms;
      },
    },
  };
  const data = run(transpile("meetingData"), globals, (id) => stubs[id] ?? require(id));
  return { data, clock, supportPath, cleanup: () => fs.rmSync(supportPath, { recursive: true, force: true }) };
}

const MINUTE = 60_000;

/** Pages of 100 notes, each made a minute apart going back from `now`. */
function notesPage(now, offset) {
  return Array.from({ length: 100 }, (_, i) => ({
    id: `note-${offset + i}`,
    title: `Note ${offset + i}`,
    created_at: new Date(now - (offset + i) * MINUTE).toISOString(),
    people: null,
    google_calendar_event: null,
  }));
}

test("each sign-in gives widgets a new account key and clears their saved data", async () => {
  const { data, supportPath, cleanup } = loadMeetingData();
  try {
    assert.equal(data.widgetAccountKey(), "", "no key before the first sign-in");

    const saved = path.join(supportPath, "widget-cache", "notes-v1.json");
    fs.mkdirSync(path.dirname(saved), { recursive: true });
    fs.writeFileSync(saved, "{}");

    await data.clearWidgetCache(); // Signed in as account A.
    const first = data.widgetAccountKey();
    assert.match(first, /^[0-9a-f-]{36}$/);
    assert.equal(fs.existsSync(saved), false, "saved notes are gone");

    await data.clearWidgetCache(); // Signed in again, as account B.
    const second = data.widgetAccountKey();
    assert.notEqual(second, first, "the cached card for A has a different key from B's");
    assert.equal(data.widgetAccountKey(), second, "the key is stable until the next sign-in");
  } finally {
    cleanup();
  }
});

test("notes that ran out of time are shared, not loaded again by every widget", async () => {
  let pages = 0;
  const start = new Date(2026, 11, 2, 12).getTime();
  const { data, clock, cleanup } = loadMeetingData({
    // Granola is slow: each page takes 6 seconds, so a 10-second budget stops after two of three.
    requestDocumentsPage: async ({ offset }) => {
      pages += 1;
      clock.now += 6_000;
      return notesPage(start, offset);
    },
  });
  try {
    const first = await data.loadMeetingRecords({ ...data.WIDGET_NOTES });
    assert.equal(pages, 2, "stopped at the time budget");
    assert.equal(first.length, 200);

    // Another widget refreshes a minute later and asks for the same.
    clock.now += MINUTE;
    const second = await data.loadMeetingRecords({ ...data.WIDGET_NOTES });
    assert.equal(pages, 2, "used the saved notes rather than loading again");
    assert.equal(second.length, 200);

    // Once the saved notes are too old, they load again.
    clock.now += 10 * MINUTE;
    await data.loadMeetingRecords({ ...data.WIDGET_NOTES });
    assert.equal(pages, 4);
  } finally {
    cleanup();
  }
});

test("a load that ran out of time doesn't answer a request for more", async () => {
  let pages = 0;
  const start = new Date(2026, 11, 2, 12).getTime();
  const { data, clock, cleanup } = loadMeetingData({
    requestDocumentsPage: async ({ offset }) => {
      pages += 1;
      clock.now += 6_000;
      return notesPage(start, offset);
    },
  });
  try {
    // The command asks for ten pages: the widgets' slow load of three isn't enough for it.
    await data.loadMeetingRecords({ ...data.WIDGET_NOTES });
    assert.equal(pages, 2);
    await data.loadMeetingRecords({ ...data.COMMAND_NOTES });
    assert.ok(pages > 2, "the command loaded its own, deeper notes");
  } finally {
    cleanup();
  }
});

/** Makes the lock another process would hold on `name`, `ageMs` old, owned by `owner`. */
function holdLock(supportPath, name, owner, ageMs) {
  const lock = path.join(supportPath, "widget-cache", `${name}.lock`);
  fs.mkdirSync(lock, { recursive: true });
  fs.writeFileSync(path.join(lock, "owner"), owner);
  const at = new Date(Date.now() - ageMs);
  fs.utimesSync(lock, at, at);
  return lock;
}
const lockOwner = (lock) => (fs.existsSync(lock) ? fs.readFileSync(path.join(lock, "owner"), "utf8") : undefined);

test("a lock held by a long command load isn't taken over", async () => {
  // Another Meeting Prep run has been loading notes for 60 s on a slow connection.
  const { data, supportPath, cleanup } = loadMeetingData({}, { start: Date.now() });
  try {
    const lock = holdLock(supportPath, "notes-deep-v1", "other-run", 60_000);
    await data.loadMeetingRecords({ ...data.COMMAND_NOTES });
    assert.equal(lockOwner(lock), "other-run", "the other run still holds its lock");
  } finally {
    cleanup();
  }
});

test("a lock left by a stopped process is taken over and released", async () => {
  let pages = 0;
  const { data, supportPath, cleanup } = loadMeetingData(
    {
      requestDocumentsPage: async () => {
        pages += 1;
        return [];
      },
    },
    { start: Date.now() },
  );
  try {
    const lock = holdLock(supportPath, "notes-deep-v1", "crashed-run", 100_000);
    await data.loadMeetingRecords({ ...data.COMMAND_NOTES });
    assert.equal(pages, 1);
    assert.equal(fs.existsSync(lock), false, "released after loading");
  } finally {
    cleanup();
  }
});

test("releasing a lock leaves it alone once another process has taken it over", async () => {
  let lock;
  const { data, supportPath, cleanup } = loadMeetingData(
    {
      requestDocumentsPage: async () => {
        // While this run loads, another decides the lock is stale and takes it over.
        lock = path.join(supportPath, "widget-cache", "notes-deep-v1.lock");
        fs.rmSync(lock, { recursive: true, force: true });
        fs.mkdirSync(lock);
        fs.writeFileSync(path.join(lock, "owner"), "other-run");
        return [];
      },
    },
    { start: Date.now() },
  );
  try {
    await data.loadMeetingRecords({ ...data.COMMAND_NOTES });
    assert.equal(lockOwner(lock), "other-run", "the other run's lock is still there");
  } finally {
    cleanup();
  }
});

/** A calendar response with these events, as refresh-google-events returns them. */
const calendarResponse = (events) => new Response(JSON.stringify({ results: [{ events }] }));

test("one malformed attendee doesn't fail the calendar", async () => {
  const start = new Date(2026, 11, 2, 12).getTime();
  const at = (ms) => ({ dateTime: new Date(ms).toISOString() });
  const { data, cleanup } = loadMeetingData({
    granolaFetch: async () =>
      calendarResponse([
        {
          id: "e1",
          summary: "Design review",
          start: at(start + 60 * MINUTE),
          end: at(start + 120 * MINUTE),
          attendees: [null, "dana@client.io", { email: "dana@client.io", displayName: "Dana" }],
        },
      ]),
  });
  try {
    const events = await data.loadCalendarEvents();
    assert.equal(events.length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(events[0].attendees)), [
      { email: "dana@client.io", displayName: "Dana" },
    ]);
  } finally {
    cleanup();
  }
});

test("the calendar is asked for again once after a rejected sign-in is refreshed", async () => {
  const start = new Date(2026, 11, 2, 12).getTime();
  const at = (ms) => ({ dateTime: new Date(ms).toISOString() });
  let token = "rejected";
  const sent = [];
  const { data, cleanup } = loadMeetingData({
    getAccessToken: async () => token,
    granolaFetch: async (_url, options) => {
      sent.push(options.headers.Authorization);
      if (sent.length === 1) {
        // The transport refreshed the sign-in but, as this isn't a catalogued read, didn't resend.
        token = "replacement";
        throw new SignInRefreshed();
      }
      return calendarResponse([{ id: "e1", start: at(start + 60 * MINUTE), end: at(start + 120 * MINUTE) }]);
    },
  });
  try {
    const events = await data.loadCalendarEvents();
    assert.equal(events.length, 1);
    assert.deepEqual(sent, ["Bearer rejected", "Bearer replacement"]);
  } finally {
    cleanup();
  }
});

test("a calendar refused again after the refresh fails instead of looping", async () => {
  let requests = 0;
  const { data, cleanup } = loadMeetingData({
    granolaFetch: async () => {
      requests += 1;
      throw new SignInRefreshed();
    },
  });
  try {
    await assert.rejects(data.loadCalendarEvents(), { name: "SignInRefreshed" });
    assert.equal(requests, 2);
  } finally {
    cleanup();
  }
});

test("loaded notes say how far back they reach, or nothing when every note loaded", async () => {
  const start = new Date(2026, 11, 2, 12).getTime();
  let total = 250;
  const { data, cleanup } = loadMeetingData({
    requestDocumentsPage: async ({ offset }) => notesPage(start, offset).slice(0, Math.max(0, total - offset)),
  });
  try {
    // 250 notes: three pages, the last one short, so all of them.
    assert.equal((await data.loadMeetingHistory({ ...data.WIDGET_NOTES })).since, undefined);
    await data.clearWidgetCache(); // So the next load is fresh rather than the saved one.
    // 1,000 notes: three pages of 300 stop short. The oldest loaded is 299 minutes old.
    total = 1000;
    const history = await data.loadMeetingHistory({ ...data.WIDGET_NOTES });
    assert.equal(history.records.length, 300);
    assert.equal(history.since, start - 299 * MINUTE);
  } finally {
    cleanup();
  }
});
