import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import ts from "typescript";

const filename = path.resolve(import.meta.dirname, "../src/lib/widgets.ts");
const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
});
const widgets = { exports: {} };
compileFunction(outputText, ["module", "exports"], { filename })(widgets, widgets.exports);
const { loadUnreadEmails, metricRangeDates, newestFirst, parseInboxFilter, rateStat, selectInboxes, shortAge } =
  widgets.exports;

const inbox = (id, email_address, unread = 1) => ({ id, email_address, name: null, unread });
const thread = (id, received_at) => ({ id, received_at, subject: id, from: "a@example.com" });

function fakeResend(inboxes, threadsByInbox) {
  const calls = [];
  return {
    calls,
    inboxes: {
      list: async () => ({ data: { data: inboxes, has_more: false }, error: null }),
      threads: {
        list: async (options) => {
          calls.push(options);
          return { data: { data: threadsByInbox[options.inboxId] ?? [], has_more: false }, error: null };
        },
      },
    },
  };
}

test("inbox filter accepts commas or spaces and ignores case", () => {
  assert.deepEqual(parseInboxFilter(" Support@Example.com,  ib_2 sales@example.com,"), [
    "support@example.com",
    "ib_2",
    "sales@example.com",
  ]);
  assert.deepEqual(parseInboxFilter(undefined), []);
});

test("an empty filter selects every inbox; unknown entries are reported", () => {
  const all = [inbox("ib_1", "support@example.com"), inbox("ib_2", "sales@example.com")];
  assert.equal(selectInboxes(all, []).selected.length, 2);
  const { selected, missing } = selectInboxes(all, ["ib_2", "typo@example.com"]);
  assert.deepEqual(
    selected.map((i) => i.id),
    ["ib_2"],
  );
  assert.deepEqual(missing, ["typo@example.com"]);
});

test("threads are newest first and capped at the widget's 12 items", () => {
  const threads = Array.from({ length: 15 }, (_, i) => thread(`t${i}`, new Date(2026, 0, 1, i).toISOString()));
  const sorted = newestFirst(threads);
  assert.equal(sorted.length, 12);
  assert.equal(sorted[0].id, "t14");
});

test("unread email skips inboxes with nothing unread and asks only for unread inbox threads", async () => {
  const resend = fakeResend([inbox("ib_1", "a@example.com", 0), inbox("ib_2", "b@example.com", 2)], {
    ib_2: [thread("t1", "2026-01-01T00:00:00Z"), thread("t2", "2026-01-02T00:00:00Z")],
  });
  const result = await loadUnreadEmails(resend, "");
  assert.equal(result.status, "ok");
  assert.deepEqual(
    result.threads.map((t) => [t.id, t.inbox.id]),
    [
      ["t2", "ib_2"],
      ["t1", "ib_2"],
    ],
  );
  assert.deepEqual(resend.calls, [{ inboxId: "ib_2", folders: ["inbox"], read: false, limit: 12 }]);
});

test("unread email reports signed out and missing inboxes instead of an empty list", async () => {
  assert.deepEqual(await loadUnreadEmails(null, ""), { status: "signed-out" });
  const resend = fakeResend([inbox("ib_1", "a@example.com")], {});
  assert.deepEqual(await loadUnreadEmails(resend, "nope@example.com"), {
    status: "missing-inboxes",
    missing: ["nope@example.com"],
  });
});

test("ages are short and never negative", () => {
  const now = Date.parse("2026-01-02T00:00:00Z");
  assert.equal(shortAge("2026-01-02T00:00:30Z", now), "now");
  assert.equal(shortAge("2026-01-01T23:15:00Z", now), "45m");
  assert.equal(shortAge("2026-01-01T19:00:00Z", now), "5h");
  assert.equal(shortAge("2025-12-30T00:00:00Z", now), "3d");
});

test("rates are percentages turned into ring fractions", () => {
  assert.deepEqual(rateStat({ open_rate: 42.345 }, "open_rate"), { value: "42.3%", fraction: 0.42345 });
  assert.deepEqual(rateStat({}, "open_rate"), { value: "—" });
});

test("metric ranges end now and start the chosen number of days earlier", () => {
  const now = new Date("2026-01-31T12:00:00Z");
  assert.deepEqual(metricRangeDates("30d", now), {
    startDate: "2026-01-01T12:00:00.000Z",
    endDate: "2026-01-31T12:00:00.000Z",
  });
});

test("opening a thread from the widget passes its inbox and the thread without the inbox", () => {
  const { threadLaunchContext } = widgets.exports;
  const unread = { ...thread("t1", "2026-01-01T00:00:00Z"), inbox: inbox("ib_1", "a@example.com") };
  assert.deepEqual(threadLaunchContext(unread), { inboxId: "ib_1", thread: thread("t1", "2026-01-01T00:00:00Z") });
});
