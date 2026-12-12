import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { LEGACY_DB_RELATIVE_PATH } from "../src/lib/database.ts";
import { run } from "../src/lib/exec.ts";
import {
  clearNotifications,
  listingProblem,
  listNotificationSources,
  summarize,
} from "../src/lib/engine.ts";
import {
  BACKUP_RUNS_TO_KEEP,
  DELIVERED_PLIST_NAME,
  EMPTY_ARCHIVE,
} from "../src/lib/remote-store.ts";
import {
  archivePath,
  count,
  createFixtureHome,
  createKeepGoingRunner,
  createRunner,
  engineOptions,
  fakeArchive,
  sql,
  SQLITE3,
} from "./helpers/fixture.mjs";

const skip = SQLITE3 ? false : "sqlite3 is not installed";

function fixtureTest(name, options, body) {
  test(name, { skip }, async (context) => {
    const fixture = createFixtureHome(options);
    context.after(fixture.cleanup);
    await body(fixture, context);
  });
}

fixtureTest(
  "clears both stores, reports real counts, and refreshes Notification Center",
  {},
  async (fixture) => {
    const { runner, calls } = createRunner();
    const report = await clearNotifications(engineOptions(fixture, runner));

    assert.equal(report.database.status, "ok");
    assert.equal(report.database.notifications, 5);
    assert.deepEqual(report.database.apps, [
      { identifier: "com.example.mail", notifications: 3 },
      { identifier: "com.example.chat", notifications: 2 },
    ]);
    assert.equal(report.database.listRows, 4);
    assert.equal(report.database.remaining, 0);
    for (const table of ["record", "delivered", "displayed"])
      assert.equal(count(fixture.dbPath, table), 0);

    assert.equal(report.remote.status, "ok");
    assert.deepEqual(report.remote.cleared, ["com.example.mail"]);
    assert.deepEqual(
      readFileSync(archivePath(fixture.home, "com.example.mail")),
      EMPTY_ARCHIVE,
    );

    assert.deepEqual(
      calls
        .filter((call) => call.file !== SQLITE3)
        .map((call) => [call.file, ...call.args].join(" ")),
      [
        "/bin/launchctl kickstart -k gui/501/com.apple.notificationcenterui.agent",
        "/bin/launchctl kickstart -k gui/501/com.apple.UserNotificationCenterAgent",
        "/bin/launchctl kill SIGTERM gui/501/com.apple.usernoted",
      ],
    );
    assert.deepEqual(summarize(report), {
      outcome: "cleared",
      title: "Cleared 5 notifications from 2 apps",
      message: undefined,
    });
  },
);

fixtureTest("leaves every other table alone", {}, async (fixture) => {
  const { runner } = createRunner();
  await clearNotifications(engineOptions(fixture, runner));

  assert.equal(count(fixture.dbPath, "requests"), 2);
  assert.equal(count(fixture.dbPath, "app"), 2);
});

test(
  "a clear costs five subprocesses however large the stores are",
  { skip },
  async (context) => {
    const archives = Object.fromEntries(
      Array.from({ length: 40 }, (_, index) => [
        `com.example.app${index}`,
        500,
      ]),
    );
    const apps = Object.fromEntries(
      Array.from({ length: 40 }, (_, index) => [`com.example.app${index}`, 10]),
    );
    const fixture = createFixtureHome({ apps, archives });
    context.after(fixture.cleanup);

    const { runner, calls } = createRunner();
    const report = await clearNotifications(engineOptions(fixture, runner));

    assert.equal(report.database.notifications, 400);
    assert.equal(report.remote.cleared.length, 40);
    assert.equal(calls.length, 5);
    assert.ok(
      calls.every(
        (call) => !["/bin/sh", "/usr/bin/osascript"].includes(call.file),
      ),
    );
  },
);

fixtureTest("leaves kept apps alone in both stores", {}, async (fixture) => {
  const before = readFileSync(archivePath(fixture.home, "com.example.mail"));
  const { runner } = createRunner();
  const report = await clearNotifications(
    engineOptions(fixture, runner, { keep: ["COM.Example.Mail", "  "] }),
  );

  assert.equal(report.scope, "keep");
  assert.equal(report.database.notifications, 2);
  assert.equal(report.database.remaining, 3);
  assert.equal(count(fixture.dbPath, "record", "WHERE app_id = 1"), 3);
  assert.equal(count(fixture.dbPath, "delivered"), 1);
  assert.equal(count(fixture.dbPath, "displayed"), 1);
  assert.deepEqual(
    readFileSync(archivePath(fixture.home, "com.example.mail")),
    before,
  );
  assert.equal(report.remote.kept, 1);
  assert.equal(summarize(report).title, "Cleared 2 notifications · kept 3");
});

fixtureTest("clears only the requested app", {}, async (fixture) => {
  const { runner } = createRunner();
  const report = await clearNotifications(
    engineOptions(fixture, runner, {
      only: ["com.example.mail"],
      keep: ["com.example.mail"],
    }),
  );

  assert.equal(report.scope, "only");
  assert.equal(report.database.notifications, 3);
  assert.equal(count(fixture.dbPath, "record"), 2);
  assert.equal(count(fixture.dbPath, "record", "WHERE app_id = 2"), 2);
  assert.deepEqual(report.remote.cleared, ["com.example.mail"]);
  assert.equal(summarize(report).title, "Cleared 3 notifications");
});

fixtureTest(
  "an empty list of requested apps clears nothing",
  {},
  async (fixture) => {
    const { runner } = createRunner();
    const report = await clearNotifications(
      engineOptions(fixture, runner, { only: [] }),
    );

    assert.equal(report.database.notifications, 0);
    assert.equal(count(fixture.dbPath, "record"), 5);
    assert.deepEqual(report.remote.cleared, []);
  },
);

fixtureTest(
  "treats identifiers as data, never as SQL",
  { apps: { "com.example.mail": 2, "it's.an.app": 1 } },
  async (fixture) => {
    const { runner } = createRunner();
    const report = await clearNotifications(
      engineOptions(fixture, runner, {
        keep: ["x' OR 1=1 --", "it's.an.app", "'; DROP TABLE record; --"],
      }),
    );

    assert.equal(report.database.status, "ok");
    assert.equal(report.database.notifications, 2);
    assert.equal(count(fixture.dbPath, "record"), 1);
  },
);

fixtureTest(
  "reports nothing to clear, and still refreshes",
  { apps: {}, archives: { "com.example.idle": 0 } },
  async (fixture) => {
    const idle = archivePath(fixture.home, "com.example.idle");
    const before = statSync(idle);
    const { runner, calls } = createRunner();
    const report = await clearNotifications(engineOptions(fixture, runner));

    assert.equal(report.database.notifications, 0);
    assert.deepEqual(report.remote.cleared, []);
    assert.equal(statSync(idle).ino, before.ino);
    assert.equal(report.services.status, "ran");
    assert.equal(calls.filter((call) => call.file !== SQLITE3).length, 3);
    assert.deepEqual(summarize(report), {
      outcome: "empty",
      title: "No notifications to clear",
      message: undefined,
    });
  },
);

fixtureTest(
  "says so when no store exists, and restarts nothing",
  { apps: null, archives: {} },
  async (fixture) => {
    const { runner, calls } = createRunner();
    const report = await clearNotifications(engineOptions(fixture, runner));

    assert.equal(report.database.status, "absent");
    assert.equal(report.remote.status, "absent");
    assert.equal(report.services.status, "skipped");
    assert.equal(calls.length, 0);
    assert.equal(summarize(report).outcome, "unsupported");
  },
);

fixtureTest(
  "finds the store where macOS 14 and earlier keep it",
  { apps: null, archives: {} },
  async (fixture) => {
    const legacyDirectory = path.join(fixture.root, "darwin-user-dir");
    const legacy = createFixtureHome({
      dbPath: path.join(legacyDirectory, LEGACY_DB_RELATIVE_PATH),
      archives: {},
    });
    try {
      const { runner } = createRunner();
      const report = await clearNotifications(
        engineOptions(fixture, runner, {
          resolveLegacyDirectory: async () =>
            path.dirname(path.dirname(path.dirname(legacy.dbPath))),
        }),
      );
      assert.equal(report.database.status, "ok");
      assert.equal(report.database.notifications, 5);
      assert.equal(count(legacy.dbPath, "record"), 0);
    } finally {
      legacy.cleanup();
    }
  },
);

// The sqlite3 shipped with macOS keeps running a script after a statement
// fails; stock sqlite3 stops. The clear must be all-or-nothing under both.
const CLI_BEHAVIOURS = [
  ["a sqlite3 that stops at an error", createRunner],
  ["a sqlite3 that keeps going after an error", createKeepGoingRunner],
];
const UNTOUCHED = [
  ["record", 5],
  ["delivered", 2],
  ["displayed", 2],
];

test(
  "the keep-going runner runs the statements after a failure",
  { skip },
  async (context) => {
    const fixture = createFixtureHome();
    context.after(fixture.cleanup);
    const result = await createKeepGoingRunner().runner(SQLITE3, [
      "-batch",
      "-bail",
      fixture.dbPath,
      "SELECT * FROM no_such_table;\nSELECT 'after';",
    ]);

    assert.match(result.stderr, /no such table/);
    assert.match(result.stdout, /after/);
  },
);

for (const [behaviour, makeRunner] of CLI_BEHAVIOURS) {
  fixtureTest(
    `reports a busy database instead of pretending it was empty, with ${behaviour}`,
    {},
    async (fixture) => {
      const release = await holdWriteLock(fixture.dbPath);
      try {
        const report = await clearNotifications(
          engineOptions(fixture, makeRunner().runner, { busyTimeoutMs: 100 }),
        );

        assert.equal(report.database.status, "busy");
        assert.match(summarize(report).title, /busy/);
        assert.equal(summarize(report).message, undefined);
        assert.equal(report.services.status, "skipped");
        assert.deepEqual(
          readFileSync(archivePath(fixture.home, "com.example.mail")),
          fakeArchive(600),
        );
      } finally {
        await release();
      }
      for (const [table, rows] of UNTOUCHED) {
        assert.equal(count(fixture.dbPath, table), rows, table);
      }
    },
  );

  fixtureTest(
    `a failure part-way through leaves the database untouched, with ${behaviour}`,
    {},
    async (fixture) => {
      sql(
        fixture.dbPath,
        "CREATE TRIGGER refuse BEFORE DELETE ON displayed BEGIN SELECT RAISE(ABORT, 'blocked by test'); END;",
      );
      const report = await clearNotifications(
        engineOptions(fixture, makeRunner().runner, { refreshServices: false }),
      );

      assert.equal(report.database.status, "failed");
      assert.match(report.database.reason, /blocked by test/);
      assert.equal(summarize(report).outcome, "failed");
      for (const [table, rows] of UNTOUCHED) {
        assert.equal(count(fixture.dbPath, table), rows, table);
      }
    },
  );

  fixtureTest(
    `clears, counts and honours the keep list, with ${behaviour}`,
    {},
    async (fixture) => {
      const report = await clearNotifications(
        engineOptions(fixture, makeRunner().runner, {
          keep: ["com.example.chat"],
          refreshServices: false,
        }),
      );

      assert.equal(report.database.status, "ok");
      assert.equal(report.database.notifications, 3);
      assert.deepEqual(report.database.apps, [
        { identifier: "com.example.mail", notifications: 3 },
      ]);
      assert.equal(report.database.listRows, 2);
      assert.equal(report.database.remaining, 2);
      assert.equal(count(fixture.dbPath, "record"), 2);
      assert.equal(count(fixture.dbPath, "delivered"), 1);
      assert.equal(count(fixture.dbPath, "displayed"), 1);
    },
  );
}

fixtureTest(
  "recognises missing Full Disk Access from sqlite3",
  {},
  async (fixture) => {
    const runner = async (file) =>
      file === SQLITE3
        ? {
            code: 1,
            stdout: "",
            stderr: `Error: unable to open database "${fixture.dbPath}": authorization denied\n`,
            timedOut: false,
          }
        : { code: 0, stdout: "", stderr: "", timedOut: false };
    const report = await clearNotifications(engineOptions(fixture, runner));

    assert.equal(report.database.status, "denied");
    const summary = summarize(report);
    assert.equal(summary.outcome, "permission");
    assert.match(summary.title, /Full Disk Access/);
  },
);

test(
  "recognises a store the process may not open",
  { skip: skip || (process.getuid?.() === 0 && "runs as root") },
  async (context) => {
    const fixture = createFixtureHome();
    const container = path.dirname(path.dirname(fixture.dbPath));
    context.after(() => {
      chmodSync(container, 0o755);
      fixture.cleanup();
    });
    chmodSync(container, 0o000);

    const { runner, calls } = createRunner();
    const report = await clearNotifications(
      engineOptions(fixture, runner, { refreshServices: false }),
    );

    assert.equal(report.database.status, "denied");
    assert.equal(calls.length, 0);
    assert.equal(summarize(report).outcome, "permission");
  },
);

fixtureTest(
  "is not affected by a personal sqlite3 configuration",
  {},
  async (fixture, context) => {
    // sqlite3 3.41 and later read $XDG_CONFIG_HOME/sqlite3/sqliterc. This one
    // would send every result to /dev/null if it were honoured.
    const original = process.env.XDG_CONFIG_HOME;
    context.after(() => {
      if (original === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = original;
    });
    const configHome = path.join(fixture.root, "config");
    mkdirSync(path.join(configHome, "sqlite3"), { recursive: true });
    writeFileSync(
      path.join(configHome, "sqlite3", "sqliterc"),
      ".output /dev/null\n",
    );
    process.env.XDG_CONFIG_HOME = configHome;

    const { runner, calls } = createRunner();
    const report = await clearNotifications(engineOptions(fixture, runner));

    assert.equal(report.database.status, "ok");
    assert.equal(report.database.notifications, 5);
    for (const call of calls.filter((entry) => entry.file === SQLITE3)) {
      assert.equal(call.args[call.args.indexOf("-init") + 1], "/dev/null");
    }
  },
);

test(
  "keeps working when an optional table disappears",
  { skip },
  async (context) => {
    const fixture = createFixtureHome({
      archives: {},
      schema: `
      CREATE TABLE app (app_id INTEGER PRIMARY KEY, identifier VARCHAR);
      CREATE TABLE record (rec_id INTEGER PRIMARY KEY, app_id INTEGER, data BLOB);
      CREATE TABLE delivered (app_id INTEGER PRIMARY KEY, list BLOB);
      INSERT INTO app VALUES (1, 'com.example.mail');
      INSERT INTO record (app_id) VALUES (1), (1);
      INSERT INTO delivered VALUES (1, x'00');`,
    });
    context.after(fixture.cleanup);

    const { runner } = createRunner();
    const listing = await listNotificationSources(
      engineOptions(fixture, runner),
    );
    assert.deepEqual(listing.sources, [
      {
        identifier: "com.example.mail",
        notifications: 2,
        latest: undefined,
        hasDeliveredArchive: false,
      },
    ]);

    const report = await clearNotifications(engineOptions(fixture, runner));
    assert.equal(report.database.status, "ok");
    assert.equal(report.database.notifications, 2);
    assert.equal(report.database.listRows, 1);
  },
);

test(
  "refuses to guess when apps cannot be matched",
  { skip },
  async (context) => {
    const fixture = createFixtureHome({
      archives: {},
      schema: `
      CREATE TABLE record (rec_id INTEGER PRIMARY KEY, app_id INTEGER, data BLOB);
      INSERT INTO record (app_id) VALUES (1), (2);`,
    });
    context.after(fixture.cleanup);
    const { runner } = createRunner();

    const kept = await clearNotifications(
      engineOptions(fixture, runner, { keep: ["com.example.mail"] }),
    );
    assert.equal(kept.database.status, "unsupported");
    assert.equal(count(fixture.dbPath, "record"), 2);
    assert.equal(summarize(kept).outcome, "unsupported");

    const everything = await clearNotifications(engineOptions(fixture, runner));
    assert.equal(everything.database.status, "ok");
    assert.equal(everything.database.notifications, 2);
    assert.deepEqual(everything.database.apps, [
      { identifier: "", notifications: 1 },
      { identifier: "", notifications: 1 },
    ]);
  },
);

test("reports a database it does not recognise", { skip }, async (context) => {
  const fixture = createFixtureHome({
    archives: {},
    schema: "CREATE TABLE something_else (id INTEGER);",
  });
  context.after(fixture.cleanup);
  const { runner } = createRunner();

  const report = await clearNotifications(engineOptions(fixture, runner));
  assert.equal(report.database.status, "unsupported");
  assert.equal(report.services.status, "skipped");
});

fixtureTest(
  "backs archives up before emptying them, and keeps only recent backups",
  { apps: {}, archives: { "com.example.mail": 600 } },
  async (fixture) => {
    const backupDir = path.join(fixture.root, "backups");
    mkdirSync(path.join(backupDir, "not-a-backup"), { recursive: true });
    const archive = archivePath(fixture.home, "com.example.mail");
    chmodSync(archive, 0o600);
    const { runner } = createRunner();

    for (let run = 0; run < BACKUP_RUNS_TO_KEEP + 2; run += 1) {
      writeFileSync(archive, fakeArchive(600 + run));
      const report = await clearNotifications(
        engineOptions(fixture, runner, {
          backupDir,
          refreshServices: false,
          now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, run)),
        }),
      );
      assert.deepEqual(report.remote.cleared, ["com.example.mail"]);
      assert.deepEqual(report.remote.failures, []);
    }

    const runs = readdirSync(backupDir)
      .filter((name) => name !== "not-a-backup")
      .sort();
    assert.equal(runs.length, BACKUP_RUNS_TO_KEEP);
    assert.match(runs.at(-1), /^2026-01-01T00-00-06-000Z-\d+$/);
    assert.equal(
      statSync(
        path.join(
          backupDir,
          runs.at(-1),
          `com.example.mail__${DELIVERED_PLIST_NAME}`,
        ),
      ).size,
      606,
    );
    assert.ok(existsSync(path.join(backupDir, "not-a-backup")));

    assert.deepEqual(readFileSync(archive), EMPTY_ARCHIVE);
    assert.equal(statSync(archive).mode & 0o777, 0o600);
    assert.deepEqual(readdirSync(path.dirname(archive)), [
      DELIVERED_PLIST_NAME,
    ]);
  },
);

fixtureTest(
  "never modifies hidden backups or treats them as delivered notifications",
  { apps: {}, archives: { "com.example.mail": 600, "com.example.chat": 0 } },
  async (fixture) => {
    const mailBackups = path.join(
      fixture.remoteRoot,
      "com.example.mail",
      ".old-backups",
    );
    const chatBackups = path.join(
      fixture.remoteRoot,
      "com.example.chat",
      ".old-backups",
    );
    for (const directory of [mailBackups, chatBackups]) mkdirSync(directory);
    writeFileSync(
      path.join(mailBackups, "DeliveredNotifications.20260522101500.plist"),
      "old",
    );
    writeFileSync(
      path.join(mailBackups, "DeliveredNotifications.20260523101500.plist"),
      "old",
    );
    writeFileSync(
      path.join(chatBackups, "DeliveredNotifications.20260522101500.plist"),
      "old",
    );
    writeFileSync(path.join(chatBackups, "notes.txt"), "not ours");

    const { runner } = createRunner();
    const report = await clearNotifications(
      engineOptions(fixture, runner, { refreshServices: false }),
    );

    assert.deepEqual(readdirSync(mailBackups).sort(), [
      "DeliveredNotifications.20260522101500.plist",
      "DeliveredNotifications.20260523101500.plist",
    ]);
    assert.deepEqual(readdirSync(chatBackups).sort(), [
      "DeliveredNotifications.20260522101500.plist",
      "notes.txt",
    ]);
    // Legacy backup folders are never mistaken for an app's archive.
    assert.deepEqual(report.remote.cleared, ["com.example.mail"]);
  },
);

fixtureTest(
  "warns when Notification Center could not be refreshed",
  {},
  async (fixture) => {
    const failing = createRunner(() => ({
      code: 113,
      stderr: "Could not find service",
    }));
    const report = await clearNotifications(
      engineOptions(fixture, failing.runner),
    );
    assert.equal(report.services.refreshed, false);
    assert.equal(summarize(report).outcome, "cleared");
    assert.match(summarize(report).title, /could not be refreshed/);

    const again = createFixtureHome();
    try {
      const partial = createRunner((_file, args) =>
        args.at(-1)?.endsWith("UserNotificationCenterAgent")
          ? { code: 113 }
          : {},
      );
      const second = await clearNotifications(
        engineOptions(again, partial.runner),
      );
      assert.equal(second.services.refreshed, false);
      assert.match(summarize(second).title, /partially/);
      assert.match(summarize(second).message, /Diagnostics/);
    } finally {
      again.cleanup();
    }
  },
);

fixtureTest(
  "lists apps with notifications without changing anything",
  {
    apps: { "com.example.mail": 3, "com.example.chat": 1 },
    archives: { "COM.EXAMPLE.MAIL": 600, "com.example.phone": 600 },
  },
  async (fixture) => {
    const { runner, calls } = createRunner();
    const listing = await listNotificationSources(
      engineOptions(fixture, runner),
    );

    assert.equal(listingProblem(listing), undefined);
    assert.deepEqual(
      listing.sources.map((source) => [
        source.identifier,
        source.notifications,
        source.hasDeliveredArchive,
      ]),
      [
        ["com.example.mail", 3, true],
        ["com.example.chat", 1, false],
        ["com.example.phone", 0, true],
      ],
    );
    // 700_000_102 seconds after 2001-01-01, the newest mail notification.
    assert.equal(listing.sources[0].latest, (700_000_102 + 978_307_200) * 1000);
    assert.equal(count(fixture.dbPath, "record"), 4);
    assert.equal(calls.length, 2);
  },
);

fixtureTest(
  "explains why the stores cannot be listed",
  { apps: null, archives: {} },
  async (fixture) => {
    const { runner } = createRunner();
    const listing = await listNotificationSources(
      engineOptions(fixture, runner),
    );

    assert.deepEqual(listing.sources, []);
    assert.equal(listingProblem(listing).outcome, "unsupported");
  },
);

fixtureTest(
  "leaves an already empty archive untouched",
  { apps: {}, archives: { "com.example.idle": 0 } },
  async (fixture) => {
    const idle = archivePath(fixture.home, "com.example.idle");
    const past = new Date("2026-01-01T00:00:00Z");
    utimesSync(idle, past, past);
    const { runner } = createRunner();

    await clearNotifications(
      engineOptions(fixture, runner, { refreshServices: false }),
    );
    assert.equal(statSync(idle).mtimeMs, past.getTime());
  },
);

/** Holds the database's write lock until `release` is called. */
async function holdWriteLock(dbPath) {
  const holder = spawn(SQLITE3, ["-batch", "-init", "/dev/null", dbPath], {
    stdio: ["pipe", "pipe", "ignore"],
  });
  const closed = new Promise((resolve) => holder.once("close", resolve));
  await new Promise((resolve, reject) => {
    holder.once("error", reject);
    holder.stdout.once("data", resolve);
    holder.stdin.write("BEGIN IMMEDIATE;\nSELECT 'locked';\n");
  });
  return async () => {
    holder.stdin.end("ROLLBACK;\n");
    await closed;
  };
}

fixtureTest(
  "waits for a brief lock instead of giving up",
  {},
  async (fixture) => {
    const release = await holdWriteLock(fixture.dbPath);
    const released = new Promise((resolve) =>
      setTimeout(() => resolve(release()), 250),
    );

    const { runner } = createRunner();
    const report = await clearNotifications(
      engineOptions(fixture, runner, {
        busyTimeoutMs: 5000,
        refreshServices: false,
      }),
    );
    await released;

    assert.equal(report.database.status, "ok");
    assert.equal(report.database.notifications, 5);
  },
);

/** Runs sqlite3 for real but rewrites the result of the clear itself. */
function tamperingRunner(change) {
  let sqliteCalls = 0;
  return async (file, args, options) => {
    if (file !== SQLITE3) {
      return { code: 0, stdout: "", stderr: "", timedOut: false };
    }
    const result = await run(file, args, options);
    sqliteCalls += 1;
    // The first call reads the schema; the second is the clear.
    return sqliteCalls === 2 ? change(result) : result;
  };
}

fixtureTest(
  "a failure after the clear took effect does not undo the report",
  {},
  async (fixture) => {
    const runner = tamperingRunner((result) => ({
      ...result,
      code: 1,
      stderr: "Error: stepping, database is locked (5)\n",
    }));
    const report = await clearNotifications(engineOptions(fixture, runner));

    assert.equal(report.database.status, "ok");
    assert.equal(report.database.notifications, 5);
  },
);

fixtureTest(
  "a clean exit without the marker row is not a success",
  {},
  async (fixture) => {
    const runner = tamperingRunner((result) => ({
      ...result,
      code: 0,
      stdout: result.stdout
        .split("\n")
        .filter((line) => !line.startsWith("k"))
        .join("\n"),
    }));
    const report = await clearNotifications(engineOptions(fixture, runner));

    assert.equal(report.database.status, "failed");
    assert.equal(summarize(report).outcome, "failed");
  },
);

fixtureTest(
  "finds archives in nested folders and never follows symbolic links",
  { apps: {}, archives: {} },
  async (fixture) => {
    const nested = path.join(
      fixture.remoteRoot,
      "group",
      "device",
      "com.example.deep",
    );
    mkdirSync(nested, { recursive: true });
    writeFileSync(path.join(nested, DELIVERED_PLIST_NAME), fakeArchive(600));

    const outside = path.join(fixture.root, "outside", "com.example.linked");
    mkdirSync(outside, { recursive: true });
    const outsideArchive = path.join(outside, DELIVERED_PLIST_NAME);
    writeFileSync(outsideArchive, Buffer.alloc(600, 0x41));
    symlinkSync(outside, path.join(fixture.remoteRoot, "linked-folder"));
    mkdirSync(path.join(fixture.remoteRoot, "com.example.file-link"));
    symlinkSync(
      outsideArchive,
      path.join(
        fixture.remoteRoot,
        "com.example.file-link",
        DELIVERED_PLIST_NAME,
      ),
    );

    const { runner } = createRunner();
    const report = await clearNotifications(
      engineOptions(fixture, runner, { refreshServices: false }),
    );

    assert.deepEqual(report.remote.cleared, ["com.example.deep"]);
    assert.deepEqual(report.remote.failures, []);
    assert.deepEqual(
      readFileSync(path.join(nested, DELIVERED_PLIST_NAME)),
      EMPTY_ARCHIVE,
    );
    assert.equal(statSync(outsideArchive).size, 600);
  },
);

fixtureTest(
  "clears an archive even when its backup cannot be written",
  { apps: {}, archives: { "com.example.mail": 600 } },
  async (fixture) => {
    const blocker = path.join(fixture.root, "not-a-folder");
    writeFileSync(blocker, "");
    const { runner } = createRunner();
    const report = await clearNotifications(
      engineOptions(fixture, runner, {
        backupDir: path.join(blocker, "backups"),
        refreshServices: false,
      }),
    );

    assert.deepEqual(report.remote.cleared, ["com.example.mail"]);
    assert.equal(report.remote.backupFailures, 1);
    assert.deepEqual(report.remote.failures, []);
    assert.equal(summarize(report).outcome, "cleared");
  },
);

test(
  "two clears at once do not trip over each other",
  { skip },
  async (context) => {
    const folders = Array.from(
      { length: 24 },
      (_, index) => `com.example.app${index}`,
    );
    const fixture = createFixtureHome({
      archives: Object.fromEntries(folders.map((folder) => [folder, 600])),
    });
    context.after(fixture.cleanup);

    const reports = await Promise.all(
      [0, 1].map(() =>
        clearNotifications(
          engineOptions(fixture, createRunner().runner, {
            backupDir: path.join(fixture.root, "backups"),
            refreshServices: false,
          }),
        ),
      ),
    );

    for (const report of reports) {
      assert.equal(report.database.status, "ok");
      assert.deepEqual(report.remote.failures, []);
    }
    assert.equal(
      reports[0].database.notifications + reports[1].database.notifications,
      5,
    );
    for (const folder of folders) {
      assert.deepEqual(
        readFileSync(archivePath(fixture.home, folder)),
        EMPTY_ARCHIVE,
      );
      assert.deepEqual(
        readdirSync(path.dirname(archivePath(fixture.home, folder))),
        [DELIVERED_PLIST_NAME],
      );
    }
  },
);

test(
  "reports an app folder it may not read instead of skipping it",
  { skip: skip || (process.getuid?.() === 0 && "runs as root") },
  async (context) => {
    const fixture = createFixtureHome({
      apps: {},
      archives: { "com.example.mail": 600, "com.example.locked": 600 },
    });
    const locked = path.join(fixture.remoteRoot, "com.example.locked");
    context.after(() => {
      chmodSync(locked, 0o755);
      fixture.cleanup();
    });
    chmodSync(locked, 0o000);

    const { runner } = createRunner();
    const listing = await listNotificationSources(
      engineOptions(fixture, runner),
    );
    assert.equal(listingProblem(listing).outcome, "permission");

    const report = await clearNotifications(
      engineOptions(fixture, runner, { refreshServices: false }),
    );
    assert.deepEqual(report.remote.cleared, []);
    assert.equal(report.database.status, "skipped");
    assert.equal(report.remote.failures.length, 1);
    assert.equal(report.remote.failures[0].denied, true);
    assert.equal(summarize(report).outcome, "permission");
  },
);

test(
  "Peek can list a readable database that cannot be cleared",
  { skip: skip || (process.getuid?.() === 0 && "runs as root") },
  async (context) => {
    const f = createFixtureHome();
    context.after(() => {
      chmodSync(f.dbPath, 0o600);
      f.cleanup();
    });
    chmodSync(f.dbPath, 0o400);
    const { runner, calls } = createRunner();
    const listed = await listNotificationSources(engineOptions(f, runner));
    assert.equal(listed.database.status, "ok");
    assert.equal(listed.sources[0].notifications, 3);
    const report = await clearNotifications(engineOptions(f, runner));
    assert.equal(report.database.status, "denied");
    assert.ok(
      calls.every((c) => c.file === SQLITE3 && c.args.includes("-readonly")),
    );
    assert.equal(count(f.dbPath, "record"), 5);
    assert.equal(
      readFileSync(archivePath(f.home, "com.example.mail")).length,
      600,
    );
  },
);

for (const [behavior, makeRunner] of CLI_BEHAVIOURS) {
  fixtureTest(
    `a missing bound filter cannot widen a clear with ${behavior}`,
    {},
    async (fixture) => {
      const { runner } = makeRunner();
      // Simulate the parameter initialization failing in the command-line tool.
      const dropTargets = (file, args, opts) =>
        runner(
          file,
          args.map((arg) =>
            arg.startsWith(".parameter set @targets ")
              ? ".parameter unset @targets"
              : arg,
          ),
          opts,
        );
      const result = await clearNotifications(
        engineOptions(fixture, dropTargets, { keep: ["com.example.chat"] }),
      );
      assert.equal(result.database.status, "failed");
      assert.equal(result.services.status, "skipped");
      assert.equal(count(fixture.dbPath, "record"), 5);
      assert.deepEqual(
        readFileSync(archivePath(fixture.home, "com.example.mail")),
        fakeArchive(600),
      );
    },
  );
}

fixtureTest(
  "a bound identifier is never part of executable SQL",
  { apps: { "co.example.quoted'\\thing": 1, other: 2 }, archives: {} },
  async (fixture) => {
    const { runner, calls } = createRunner();
    const report = await clearNotifications(
      engineOptions(fixture, runner, { only: ["co.example.quoted'\\thing"] }),
    );
    assert.equal(report.database.notifications, 1);
    assert.equal(count(fixture.dbPath, "record"), 2);
    const sqlText = calls
      .filter((c) => c.file === SQLITE3)
      .at(-1)
      .args.at(-1);
    assert.ok(!sqlText.includes("co.example"));
    assert.match(sqlText, /@targets/);
  },
);

fixtureTest(
  "backup opt-in produces private copies with owner-only permissions",
  {},
  async (fixture) => {
    const { runner } = createRunner();
    const backupDir = path.join(fixture.root, "backup");
    const report = await clearNotifications(
      engineOptions(fixture, runner, { backupDir }),
    );
    assert.equal(report.remote.backupFailures, 0);
    const run = path.join(backupDir, readdirSync(backupDir)[0]);
    assert.equal(statSync(run).mode & 0o777, 0o700);
    assert.equal(
      statSync(path.join(run, readdirSync(run)[0])).mode & 0o777,
      0o600,
    );
  },
);
