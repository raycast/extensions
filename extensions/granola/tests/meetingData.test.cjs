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
    // Lets a test act as another process at a precise moment.
    "node:fs/promises": api.fsPromises ?? require("node:fs/promises"),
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

    const saved = path.join(supportPath, "widget-cache", "default", "notes-v1.json");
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
  const lock = path.join(supportPath, "widget-cache", "default", `${name}.lock`);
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
        lock = path.join(supportPath, "widget-cache", "default", "notes-deep-v1.lock");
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

// Arrays made inside the sandbox have its prototypes, so compare plain copies.
const plainIds = (records) => JSON.parse(JSON.stringify(records.map((record) => record.id)));

test("a load that finishes after signing in as someone else doesn't fill the new account's cache", async () => {
  const start = new Date(2026, 11, 2, 12).getTime();
  let account = "a";
  const loaded = loadMeetingData({
    requestDocumentsPage: async () => {
      const page = [
        {
          id: `${account}-note`,
          title: `Meeting of ${account}`,
          created_at: new Date(start).toISOString(),
          people: null,
          google_calendar_event: null,
        },
      ];
      if (account === "a") {
        // While account A's notes are on their way, someone signs in as B.
        account = "b";
        await loaded.data.clearWidgetCache();
      }
      return page;
    },
  });
  const { data, cleanup } = loaded;
  try {
    await data.clearWidgetCache(); // Signed in as A.
    const first = await data.loadMeetingRecords({ ...data.WIDGET_NOTES });
    assert.deepEqual(plainIds(first), ["a-note"], "the widget that asked as A gets A's notes");
    const second = await data.loadMeetingRecords({ ...data.WIDGET_NOTES });
    assert.deepEqual(plainIds(second), ["b-note"], "B's widgets load B's notes, not the ones A's load saved");
  } finally {
    cleanup();
  }
});

test("Talk Time's notes stop in time to leave its transcripts their time", async () => {
  const start = new Date(2026, 11, 2, 12).getTime();
  let pages = 0;
  let pageMs = 1_000;
  const { data, clock, cleanup } = loadMeetingData({
    requestDocumentsPage: async ({ offset }) => {
      pages += 1;
      clock.now += pageMs;
      return notesPage(start, offset);
    },
  });
  try {
    // Meeting Prep loaded three pages, so within the hour every widget's load takes on three.
    await data.loadMeetingRecords({ ...data.WIDGET_NOTES });
    assert.equal(pages, 3);
    clock.now += 20 * MINUTE;

    // Now Granola is slow: 9 seconds a page. Talk Time's notes must be in within 15 seconds.
    pageMs = 9_000;
    pages = 0;
    const asked = clock.now;
    await data.loadMeetingRecords({ ...data.RECENT_NOTES, deadline: asked + 15_000 });
    assert.equal(pages, 1, "a second page could have run past the deadline, so it wasn't started");
    assert.ok(clock.now - asked <= 15_000);

    // Stopping for Talk Time's deadline isn't the shared budget running out: Meeting Prep, which
    // has no deadline, loads its three pages rather than taking the one.
    pages = 0;
    pageMs = 1_000;
    await data.loadMeetingRecords({ ...data.WIDGET_NOTES });
    assert.equal(pages, 3);
  } finally {
    cleanup();
  }
});

test("transcripts stop starting at the caller's deadline", async () => {
  let requests = 0;
  const { data, clock, cleanup } = loadMeetingData({
    requestTranscriptSegments: async () => {
      requests += 1;
      clock.now += 4_000;
      return [];
    },
  });
  try {
    const records = Array.from({ length: 8 }, (_, i) => ({
      id: `note-${i}`,
      title: `Call ${i}`,
      createdAt: new Date(clock.now - i * MINUTE).toISOString(),
      people: [],
    }));
    const result = await data.loadTalkTimes(records, { deadline: clock.now + 1_000 });
    assert.equal(requests, 1, "only the transcript started before the deadline");
    assert.equal(result.failed, 7, "the ones not reached count as not loaded, so the card can say so");
  } finally {
    cleanup();
  }
});

test("a widget's wider notes load is kept for an hour after it asked, not for good", async () => {
  const start = new Date(2026, 11, 2, 12).getTime();
  let pages = 0;
  const { data, clock, cleanup } = loadMeetingData({
    requestDocumentsPage: async ({ offset }) => {
      pages += 1;
      return notesPage(start, offset);
    },
  });
  try {
    // Meetings This Week loads three pages once; then only Next Meeting runs, every 15 minutes.
    await data.loadMeetingRecords({ ...data.WIDGET_NOTES });
    const perRun = [];
    for (let run = 0; run < 8; run++) {
      clock.now += 15 * MINUTE;
      pages = 0;
      await data.loadMeetingRecords({ ...data.RECENT_NOTES });
      perRun.push(pages);
    }
    // Within the hour it reloads all three, so it doesn't replace them with one; after it, just one.
    assert.deepEqual(perRun, [3, 3, 3, 1, 1, 1, 1, 1]);
  } finally {
    cleanup();
  }
});

test("a later page failing keeps the notes already loaded", async () => {
  const start = new Date(2026, 11, 2, 12).getTime();
  let pages = 0;
  const { data, cleanup } = loadMeetingData({
    requestDocumentsPage: async ({ offset }) => {
      pages += 1;
      if (offset > 0) throw new GranolaRequestError(429, "/v2/get-documents");
      return notesPage(start, offset);
    },
  });
  try {
    const records = await data.loadMeetingRecords({ ...data.WIDGET_NOTES });
    assert.equal(records.length, 100, "the first page's notes, rather than an error");
    // The next widget that wants more tries again rather than taking the one page as enough.
    await data.loadMeetingRecords({ ...data.WIDGET_NOTES });
    assert.equal(pages, 4);
  } finally {
    cleanup();
  }
});

test("a first page failing still fails the load", async () => {
  const { data, cleanup } = loadMeetingData({
    requestDocumentsPage: async () => {
      throw new GranolaRequestError(503, "/v2/get-documents");
    },
  });
  try {
    await assert.rejects(data.loadMeetingRecords({ ...data.WIDGET_NOTES }), /HTTP 503/);
  } finally {
    cleanup();
  }
});

test("losing a new lock to a process that took it for stale tries again instead of failing", async () => {
  const real = require("node:fs/promises");
  let raced = false;
  let pages = 0;
  const { data, cleanup } = loadMeetingData(
    {
      requestDocumentsPage: async () => {
        pages += 1;
        return [];
      },
      fsPromises: {
        ...real,
        writeFile: async (file, ...rest) => {
          if (!raced && String(file).endsWith(`notes-v1.lock${path.sep}owner`)) {
            // Between this process making the lock and marking it, another removes it.
            raced = true;
            await real.rm(path.dirname(String(file)), { recursive: true, force: true });
          }
          return real.writeFile(file, ...rest);
        },
      },
    },
    { start: Date.now() },
  );
  try {
    await data.loadMeetingRecords({ ...data.WIDGET_NOTES });
    assert.ok(raced);
    assert.equal(pages, 1);
  } finally {
    cleanup();
  }
});
