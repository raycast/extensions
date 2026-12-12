import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { clearNotifications, summarize } from "../src/lib/engine.ts";
import {
  frontmostIdentifier,
  updateRules,
  readRules,
} from "../src/lib/rules.ts";
import { diagnose } from "../src/lib/diagnostics.ts";
import { withNotificationLock } from "../src/lib/lock.ts";
import { accumulate, readStatistics } from "../src/lib/statistics.ts";
import {
  archivePath,
  createFixtureHome,
  createRunner,
  engineOptions,
  count,
  sql,
  SQLITE3,
  fakeArchive,
} from "./helpers/fixture.mjs";

function fixture(name, options, check) {
  test(name, { skip: !SQLITE3 }, async (t) => {
    const f = createFixtureHome(options);
    t.after(f.cleanup);
    const { runner, calls } = createRunner();
    await check(
      f,
      (extra) => clearNotifications(engineOptions(f, runner, extra)),
      calls,
    );
  });
}

test("permanent and temporary protections survive round-trips and expire exactly on time", () => {
  assert.deepEqual(readRules(), []);
  const now = new Date(2026, 2, 7, 23, 30, 0);
  const rules = readRules('["com.always"]');
  const hour = updateRules(rules, "com.chat", "hour", now);
  const next = updateRules(readRules(hour, +now), "com.mail", "tomorrow", now);
  const midnight = +new Date(2026, 2, 8);
  assert.deepEqual(
    readRules(next, midnight - 1).map((r) => r.until),
    [undefined, +now + 3600000, midnight],
  );
  assert.deepEqual(
    readRules(next, midnight).map((r) => r.identifier),
    ["com.always", "com.chat"],
  );
  assert.deepEqual(readRules(next, +now + 3600000), rules);
  assert.equal(
    updateRules(readRules(hour, +now), "COM.CHAT", "always"),
    '["com.always","COM.CHAT"]',
  );
  assert.equal(
    updateRules(readRules(hour, +now), "COM.CHAT", "remove"),
    '["com.always"]',
  );
  assert.throws(() => updateRules([], "", "hour"));
});

test("bad keep data and ambiguous current apps never broaden the target", () => {
  for (const raw of [
    "{",
    "null",
    "[]x",
    "[null]",
    '{"version":3,"rules":[]}',
    ...[
      [null],
      [{ identifier: "" }],
      [{ identifier: "a", until: "invalid" }],
      [{ identifier: "a" }, { identifier: "A" }],
    ].map((rules) => JSON.stringify({ version: 2, rules })),
  ])
    assert.throws(() => readRules(raw));
  for (const id of [
    undefined,
    "",
    "  ",
    "com.raycast.macos",
    "com.raycast.macos.beta",
    "\0broken",
  ])
    assert.throws(() => frontmostIdentifier(id));
  assert.equal(frontmostIdentifier("Com.Example"), "Com.Example");
});

test("local counts combine app casing, omit unknown quantities and reject damaged statistics", () => {
  const a = accumulate(
    readStatistics(),
    [
      { identifier: "A", notifications: 2 },
      { identifier: "B", notifications: 6 },
      { identifier: "archive", notifications: 0 },
    ],
    1,
    4,
  );
  const b = accumulate(
    readStatistics(JSON.stringify(a)),
    [
      { identifier: "a", notifications: 5 },
      { identifier: "C", notifications: 6 },
    ],
    7,
    12.2,
  );
  assert.equal(b.days.length, 1);
  assert.equal(b.days[0].runs, 2);
  assert.deepEqual(b.days[0].counts, b.counts);
  assert.deepEqual(b, {
    days: b.days,
    runs: 2,
    counts: [
      { identifier: "a", notifications: 7 },
      { identifier: "B", notifications: 6 },
      { identifier: "C", notifications: 6 },
    ],
    lastEngineMs: 7,
    lastCommandMs: 12,
  });
  for (const raw of [
    "null",
    "{}",
    JSON.stringify({ ...b, counts: [{}] }),
    JSON.stringify({ ...b, runs: -1 }),
  ])
    assert.throws(() => readStatistics(raw));
});

test(
  "the command lock rejects overlap across processes and always releases after failure",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const f = createFixtureHome({ apps: null, archives: {} });
    t.after(f.cleanup);
    let entered = 0;
    await withNotificationLock(f.root, async () => {
      await assert.rejects(
        withNotificationLock(f.root, async () => {
          entered++;
        }),
        /already running/,
      );
      const other = spawnSync("/usr/bin/lockf", [
        "-ks",
        "-t",
        "0",
        f.root + "/clear-notifications.lock",
        "/usr/bin/true",
      ]);
      assert.equal(other.status, 75);
    });
    assert.equal(entered, 0);
    await assert.rejects(
      withNotificationLock(f.root, async () => {
        throw new Error("intentional");
      }),
      /intentional/,
    );
    assert.equal(await withNotificationLock(f.root, async () => 42), 42);
  },
);

for (const [label, schema] of [
  ["unknown", "CREATE TABLE unrelated (id INTEGER);"],
  ["unexpected record columns", "CREATE TABLE record (id INTEGER);"],
  ["unscopable", "CREATE TABLE record(rec_id INTEGER, app_id INTEGER);"],
]) {
  fixture(
    label + " database leaves archives untouched",
    { schema },
    async (f, clear) => {
      const path = archivePath(f.home, "com.example.mail");
      const report = await clear({ keep: ["com.chat"] });
      assert.equal(summarize(report).outcome, "unsupported");
      assert.equal(report.services.status, "skipped");
      assert.deepEqual(readFileSync(path), fakeArchive(600));
    },
  );
}

fixture("unknown archive blocks SQLite and refresh", {}, async (f, clear) => {
  const file = archivePath(f.home, "com.example.mail");
  writeFileSync(file, Buffer.alloc(600));
  const report = await clear();
  assert.equal(report.database.status, "skipped");
  assert.equal(report.services.status, "skipped");
  assert.equal(summarize(report).outcome, "failed");
  assert.equal(count(f.dbPath, "record"), 5);
  assert.equal(readFileSync(file).length, 600);
});

fixture(
  "a newer delivery between preflight and swap survives",
  {},
  async (f) => {
    const file = archivePath(f.home, "com.example.mail");
    const { runner } = createRunner();
    const newer = fakeArchive(900);
    const wrapped = async (fileName, args, options) => {
      const result = await runner(fileName, args, options);
      if (args.at(-1).includes("INSERT INTO clear_run"))
        writeFileSync(file, newer);
      return result;
    };
    const report = await clearNotifications(engineOptions(f, wrapped));
    assert.equal(report.database.notifications, 5);
    assert.equal(report.remote.failures.length, 1);
    assert.match(summarize(report).message, /changed/);
    assert.deepEqual(readFileSync(file), newer);
  },
);

const before = (978307200 + 800000000) * 1000;
fixture(
  "clear older skips mixed, equal, null, unknown, protected and archive-backed sources",
  {
    apps: {
      old: 2,
      mixed: 2,
      boundary: 1,
      undated: 1,
      protected: 1,
      archived: 1,
      zero: 1,
    },
    archives: { ARCHIVED: 600 },
  },
  async (f, clear) => {
    sql(
      f.dbPath,
      `UPDATE record SET delivered_date=800000001 WHERE rec_id=4;
      UPDATE record SET delivered_date=800000000 WHERE app_id=3;
      UPDATE record SET delivered_date=NULL WHERE app_id=4;
      UPDATE record SET delivered_date=0 WHERE app_id=7;
      INSERT INTO record(app_id,delivered_date) VALUES(42,17);`,
    );
    const r = await clear({ before, keep: ["PROTECTED"] });
    assert.deepEqual(r.database.apps, [
      { identifier: "old", notifications: 2 },
    ]);
    assert.equal(r.database.remaining, 8);
    for (const table of ["delivered", "displayed"])
      assert.equal(
        sql(f.dbPath, `SELECT app_id FROM ${table} ORDER BY app_id`),
        "2\n3\n4\n5\n6\n7",
      );
    assert.equal(readFileSync(archivePath(f.home, "ARCHIVED")).length, 600);
    const none = await clear({ before, keep: ["PROTECTED"] });
    assert.equal(none.services.status, "skipped");
    assert.equal(summarize(none).outcome, "empty");
  },
);

fixture("unsafe cutoffs never become clear-all", {}, async (f, clear) => {
  for (const bad of [0, NaN, Date.now() + 60000])
    assert.equal((await clear({ before: bad })).database.status, "unsupported");
  assert.equal(count(f.dbPath, "record"), 5);
});
fixture(
  "age clearing requires a database",
  { apps: null },
  async (f, clear) => {
    assert.equal((await clear({ before })).database.status, "unsupported");
    assert.equal(
      readFileSync(archivePath(f.home, "com.example.mail")).length,
      600,
    );
  },
);

fixture(
  "repeat shortcut suppresses only empty refreshes, never a fresh delivery",
  {},
  async (f, clear) => {
    assert.equal((await clear({ recentRefresh: true })).services.status, "ran");
    assert.equal(
      (await clear({ recentRefresh: true })).services.status,
      "skipped",
    );
    assert.equal(
      (await clear({ only: ["absent"] })).services.status,
      "skipped",
    );
    assert.equal((await clear()).services.status, "ran");
    sql(f.dbPath, "INSERT INTO record(app_id) VALUES(1)");
    assert.equal((await clear({ recentRefresh: true })).services.status, "ran");
  },
);

fixture(
  "diagnostics check permissions and registrations using read-only commands",
  {},
  async (f) => {
    const { runner, calls } = createRunner(() => ({
      stdout: "  state = running\n",
    }));
    const result = await diagnose(f.home, 501, runner);
    assert.equal(
      result.every((check) => check.status === "ok"),
      true,
    );
    assert.equal(calls.length, 4);
    for (const call of calls) {
      if (call.file === SQLITE3) assert.ok(call.args.includes("-readonly"));
      else assert.equal(call.args[0], "print");
    }
    assert.equal(count(f.dbPath, "record"), 5);
    assert.equal(
      readFileSync(archivePath(f.home, "com.example.mail")).length,
      600,
    );
    const failed = await diagnose(
      f.home,
      501,
      createRunner(() => ({ code: 1 })).runner,
    );
    assert.equal(failed.filter((c) => c.status === "warning").length, 3);
  },
);

fixture(
  "diagnostics distinguish unsupported stores and unreadable archives",
  { schema: "CREATE TABLE other (id INTEGER);" },
  async (f) => {
    writeFileSync(archivePath(f.home, "com.example.mail"), Buffer.alloc(600));
    const checks = await diagnose(f.home, 501, createRunner().runner);
    assert.equal(checks.filter((c) => c.status === "error").length, 2);
  },
);

fixture(
  "one recent delivery protects every casing of that app",
  { apps: { chat: 2, CHAT: 1, second: 2 }, archives: {} },
  async (f, clear) => {
    sql(f.dbPath, "UPDATE record SET delivered_date=800000001 WHERE app_id=2");
    const report = await clear({ before });
    assert.deepEqual(report.database.apps, [
      { identifier: "second", notifications: 2 },
    ]);
    assert.equal(count(f.dbPath, "record"), 3);
  },
);

test("a failed refresh, invalid time or clock adjustment cannot prolong the reuse window", async () => {
  const { canReuseRefresh } = await import("../src/lib/services.ts");
  const now = 1700000000000;
  for (const x of [
    undefined,
    "",
    "invalid",
    "0",
    String(now + 10),
    String(now - 11000),
    String(now - 60000),
  ])
    assert.equal(canReuseRefresh(x, now), false);
  for (const elapsed of [0, 3020, 7000, 10999])
    assert.equal(canReuseRefresh(String(now - elapsed), now), true);
});

fixture(
  "warm clears refresh the UI alone, then a cold empty run refreshes all agents",
  {},
  async (f, clear, calls) => {
    const warm = await clear({ recentRefresh: true });
    assert.equal(warm.services.mode, "interface");
    assert.deepEqual(
      warm.services.steps.map((s) => s.label),
      ["com.apple.notificationcenterui.agent"],
    );
    assert.ok(warm.services.steps[0].durationMs >= 0);
    assert.equal(count(f.dbPath, "record"), 0);
    assert.equal(
      (await clear({ recentRefresh: true })).services.status,
      "skipped",
    );
    assert.equal((await clear()).services.mode, "full");
    assert.equal(calls.filter((c) => c.file !== SQLITE3).length, 4);
  },
);

fixture(
  "confirmed store data is available while refresh is pending",
  {},
  async (f) => {
    let phase;
    const { runner } = createRunner();
    const report = await clearNotifications(
      engineOptions(
        f,
        async (file, ...args) => {
          if (file !== SQLITE3) {
            assert.equal(phase.database.notifications, 5);
            assert.equal(count(f.dbPath, "record"), 0);
            if (args[0][0] === "kickstart") throw new Error("unavailable");
          }
          return runner(file, ...args);
        },
        { onRefresh: (snapshot) => (phase = snapshot) },
      ),
    );
    assert.equal(phase.services.status, "skipped");
    assert.deepEqual(
      report.services.steps.map((s) => s.ok),
      [false, false, true],
    );
    assert.ok(report.durationMs >= phase.durationMs);
    assert.match(summarize(report).title, /partially/);
  },
);
