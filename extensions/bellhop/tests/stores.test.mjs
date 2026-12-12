import { updateRules } from "../src/lib/rules.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildClearSql,
  buildListSql,
  classifySqliteFailure,
} from "../src/lib/database.ts";
import { breakdownRows } from "../src/lib/breakdown.ts";
import {
  clearedApps,
  listingProblem,
  listNotificationSources,
  summarize,
} from "../src/lib/engine.ts";
import { describeFailure, run } from "../src/lib/exec.ts";
import {
  normalizeIdentifiers,
  parseKeepList,
  resolveScope,
  scopeSelects,
} from "../src/lib/identifiers.ts";
import {
  EMPTY_ARCHIVE,
  EMPTY_ARCHIVE_MAX_BYTES,
} from "../src/lib/remote-store.ts";
import { serviceCommands } from "../src/lib/services.ts";
import {
  createFixtureHome,
  createRunner,
  engineOptions,
  SQLITE3,
} from "./helpers/fixture.mjs";

const FULL_SCHEMA = new Map([
  ["app", new Set(["app_id", "identifier", "badge"])],
  ["record", new Set(["rec_id", "app_id", "uuid", "data", "delivered_date"])],
  ["delivered", new Set(["app_id", "list"])],
  ["displayed", new Set(["app_id", "list"])],
]);

/** Decodes the subset of the binary property list format a keyed archive uses. */
function parseBinaryPlist(buffer) {
  assert.equal(buffer.subarray(0, 8).toString("latin1"), "bplist00");
  const trailer = buffer.subarray(buffer.length - 32);
  const offsetSize = trailer[6];
  const referenceSize = trailer[7];
  const objectCount = Number(trailer.readBigUInt64BE(8));
  const topObject = Number(trailer.readBigUInt64BE(16));
  const tableOffset = Number(trailer.readBigUInt64BE(24));
  const offsets = Array.from({ length: objectCount }, (_, index) =>
    buffer.readUIntBE(tableOffset + index * offsetSize, offsetSize),
  );

  function length(marker, position) {
    if ((marker & 0x0f) !== 0x0f) return [marker & 0x0f, position + 1];
    const size = 1 << (buffer[position + 1] & 0x0f);
    return [buffer.readUIntBE(position + 2, size), position + 2 + size];
  }

  function read(index) {
    const position = offsets[index];
    const marker = buffer[position];
    const kind = marker >> 4;
    if (kind === 0x1)
      return buffer.readUIntBE(position + 1, 1 << (marker & 0x0f));
    if (kind === 0x8)
      return { uid: buffer.readUIntBE(position + 1, (marker & 0x0f) + 1) };
    const [size, start] = length(marker, position);
    if (kind === 0x5)
      return buffer.subarray(start, start + size).toString("latin1");
    const reference = (slot) =>
      read(buffer.readUIntBE(start + slot * referenceSize, referenceSize));
    if (kind === 0xa)
      return Array.from({ length: size }, (_, slot) => reference(slot));
    if (kind === 0xd) {
      return Object.fromEntries(
        Array.from({ length: size }, (_, slot) => [
          reference(slot),
          reference(size + slot),
        ]),
      );
    }
    throw new Error(`Unexpected object marker 0x${marker.toString(16)}`);
  }

  return read(topObject);
}

test("the empty archive is a keyed archive whose root is nil", () => {
  assert.deepEqual(parseBinaryPlist(EMPTY_ARCHIVE), {
    $archiver: "NSKeyedArchiver",
    $objects: ["$null"],
    $top: { root: { uid: 0 } },
    $version: 100000,
  });
  // The size at or below which an archive counts as already empty.
  assert.equal(EMPTY_ARCHIVE_MAX_BYTES, 135);
  assert.equal(EMPTY_ARCHIVE.length, 135);
});

test("identifiers are trimmed, deduplicated without regard to case, and filtered", () => {
  assert.deepEqual(
    normalizeIdentifiers([
      " com.a ",
      "COM.A",
      "",
      "  ",
      7,
      null,
      "com.b",
      "bad\u0000id",
      "tab\tid",
    ]),
    ["com.a", "com.b"],
  );
  assert.deepEqual(normalizeIdentifiers(undefined), []);
});

test("an explicit list of apps wins over the keep list", () => {
  assert.deepEqual(resolveScope({}), { mode: "all" });
  assert.deepEqual(resolveScope({ keep: [] }), { mode: "all" });
  assert.deepEqual(resolveScope({ keep: ["com.a"] }), {
    mode: "keep",
    identifiers: ["com.a"],
  });
  assert.deepEqual(resolveScope({ keep: ["com.a"], only: ["com.b"] }), {
    mode: "only",
    identifiers: ["com.b"],
  });
  assert.deepEqual(resolveScope({ only: [] }), {
    mode: "only",
    identifiers: [],
  });

  assert.equal(scopeSelects({ mode: "all" }, "com.a"), true);
  assert.equal(
    scopeSelects({ mode: "keep", identifiers: ["com.a"] }, "COM.A"),
    false,
  );
  assert.equal(
    scopeSelects({ mode: "keep", identifiers: ["com.a"] }, "com.b"),
    true,
  );
  assert.equal(
    scopeSelects({ mode: "only", identifiers: ["com.a"] }, "Com.A"),
    true,
  );
  assert.equal(scopeSelects({ mode: "only", identifiers: [] }, "com.a"), false);
});

test("every delete happens inside one statement, and the marker with it", () => {
  const plan = buildClearSql(FULL_SCHEMA, { mode: "all" });
  assert.equal(plan.ok, true);
  const statements = plan.sql.split("\n");

  const begin = statements.indexOf(
    "CREATE TEMP TRIGGER clear_stores AFTER INSERT ON clear_run BEGIN",
  );
  const end = statements.indexOf("END;");
  assert.ok(begin > 0 && end > begin);

  const body = statements.slice(begin + 1, end);
  const marker = "  INSERT INTO clear_report VALUES ('k', '', 0);";
  for (const statement of [
    "  DELETE FROM record;",
    "  DELETE FROM delivered;",
    "  DELETE FROM displayed;",
  ]) {
    assert.ok(body.includes(statement), statement);
    assert.ok(body.indexOf(statement) < body.indexOf(marker), statement);
  }
  assert.equal(body.at(-1), marker);

  // Nothing outside the trigger deletes, and nothing relies on a
  // transaction that a keep-going sqlite3 would commit after a failure.
  const outside = [
    ...statements.slice(0, begin),
    ...statements.slice(end + 1),
  ].join("\n");
  assert.doesNotMatch(outside, /DELETE|COMMIT|BEGIN|'k'/);

  const fire = statements.indexOf("INSERT INTO clear_run VALUES (1);");
  const read = statements.indexOf("SELECT tag, name, n FROM clear_report;");
  const checkpoint = statements.indexOf("PRAGMA wal_checkpoint(TRUNCATE);");
  assert.ok(end < fire && fire < read && read < checkpoint);
  assert.doesNotMatch(plan.sql, /requests|snoozed|categories|DROP|VACUUM/i);
});

test("scoped clears bind identifiers separately and never widen the request", () => {
  const kept = buildClearSql(FULL_SCHEMA, {
    mode: "keep",
    identifiers: ["it's"],
  });
  assert.match(
    kept.sql,
    /DELETE FROM record WHERE app_id IS NULL OR app_id NOT IN \(SELECT app_id FROM app WHERE/,
  );
  assert.doesNotMatch(kept.sql, /it''s/);
  assert.deepEqual(kept.bindings.targets, ["it's"]);
  assert.match(kept.sql, /json_each\(NEW.targets\)/);

  const only = buildClearSql(FULL_SCHEMA, {
    mode: "only",
    identifiers: ["com.a", "com.b"],
  });
  assert.match(
    only.sql,
    /DELETE FROM displayed WHERE app_id IN \(SELECT app_id FROM app WHERE/,
  );
  assert.doesNotMatch(only.sql, /com\.a|com\.b/);
  assert.deepEqual(only.bindings.targets, ["com.a", "com.b"]);

  assert.match(
    buildClearSql(FULL_SCHEMA, { mode: "only", identifiers: [] }).sql,
    /DELETE FROM record WHERE 0;/,
  );

  // A list table that cannot be scoped by app is skipped, not emptied.
  const unkeyed = new Map(FULL_SCHEMA).set("displayed", new Set(["list"]));
  const scoped = buildClearSql(unkeyed, {
    mode: "only",
    identifiers: ["com.a"],
  });
  assert.doesNotMatch(scoped.sql, /DELETE FROM displayed/);
  assert.match(
    buildClearSql(unkeyed, { mode: "all" }).sql,
    /DELETE FROM displayed;/,
  );
});

test("the plan refuses layouts it cannot clear safely", () => {
  assert.equal(buildClearSql(new Map(), { mode: "all" }).ok, false);

  const anonymous = new Map([["record", new Set(["rec_id", "app_id"])]]);
  assert.equal(buildClearSql(anonymous, { mode: "all" }).ok, true);
  assert.equal(
    buildClearSql(anonymous, { mode: "keep", identifiers: ["com.a"] }).ok,
    false,
  );
  assert.equal(
    buildClearSql(anonymous, { mode: "only", identifiers: ["com.a"] }).ok,
    false,
  );
});

test("the listing only reads", () => {
  const listing = buildListSql(FULL_SCHEMA);
  assert.match(listing, /^SELECT 'a', /);
  assert.match(listing, /MAX\(delivered_date\)/);
  assert.doesNotMatch(listing, /DELETE|UPDATE|INSERT|BEGIN/i);
  assert.doesNotMatch(
    buildListSql(new Map([["record", new Set(["rec_id"])]])),
    /delivered_date|GROUP BY/,
  );
});

test("sqlite3 failures are told apart", () => {
  const failure = (stderr, extra = {}) =>
    classifySqliteFailure(
      { code: 1, stdout: "", stderr, timedOut: false, ...extra },
      "/db",
    ).status;

  assert.equal(
    failure('Error: unable to open database "/db": authorization denied'),
    "denied",
  );
  assert.equal(
    failure("Error: unable to open database file: Operation not permitted"),
    "denied",
  );
  assert.equal(
    failure("Error: stepping, attempt to write a readonly database (8)"),
    "denied",
  );
  assert.equal(failure("Error: stepping, database is locked (5)"), "busy");
  assert.equal(failure("", { timedOut: true, code: null }), "busy");
  assert.equal(failure("Error: in prepare, no such table: record"), "failed");

  assert.deepEqual(
    classifySqliteFailure(
      {
        code: 1,
        stdout: "",
        stderr: "Error: in prepare, no such table: record\n",
        timedOut: false,
      },
      "/db",
    ),
    {
      status: "failed",
      path: "/db",
      reason: "no such table: record",
    },
  );
});

test("a missing binary is reported, not thrown", async () => {
  const result = await run("/nonexistent/binary", ["--version"]);
  assert.equal(result.code, null);
  assert.equal(result.spawnError, "ENOENT");
  assert.equal(
    describeFailure(result, "/nonexistent/binary"),
    "/nonexistent/binary is not available",
  );

  const invalid = await run("/bin/echo", ["nul\u0000byte"]);
  assert.equal(invalid.code, null);
  assert.ok(invalid.spawnError);
});

test("a hung command is killed at its timeout", async () => {
  const result = await run("/bin/sleep", ["5"], { timeoutMs: 100 });
  assert.equal(result.timedOut, true);
  assert.equal(result.code, null);
});

test(
  "a missing sqlite3 is a failure, not an empty store",
  { skip: SQLITE3 ? false : "sqlite3 is not installed" },
  async (context) => {
    const fixture = createFixtureHome();
    context.after(fixture.cleanup);
    const report = await (
      await import("../src/lib/engine.ts")
    ).clearNotifications({
      ...engineOptions(fixture, run),
      sqlite3Path: "/nonexistent/sqlite3",
      refreshServices: false,
    });

    assert.equal(report.database.status, "failed");
    assert.match(report.database.reason, /not available/);
    assert.equal(summarize(report).outcome, "failed");
  },
);

test("the refresh restarts agents and never opens Notification Center", () => {
  const commands = serviceCommands(502);
  assert.deepEqual(
    commands.map((command) => command.file),
    ["/bin/launchctl", "/bin/launchctl", "/bin/launchctl"],
  );
  assert.deepEqual(commands[0].args, [
    "kickstart",
    "-k",
    "gui/502/com.apple.notificationcenterui.agent",
  ]);
  assert.deepEqual(commands[2].args, [
    "kill",
    "SIGTERM",
    "gui/502/com.apple.usernoted",
  ]);
  assert.doesNotMatch(
    JSON.stringify(commands),
    /osascript|open |NotificationCenter\b|ControlCenter/,
  );
});

test(
  "unattributed notifications are added up in the listing",
  { skip: SQLITE3 ? false : "sqlite3 is not installed" },
  async (context) => {
    const fixture = createFixtureHome({
      archives: {},
      schema: `
      CREATE TABLE record (rec_id INTEGER PRIMARY KEY, app_id INTEGER, delivered_date REAL);
      INSERT INTO record (app_id, delivered_date) VALUES (1, 10), (2, 30), (2, 20);`,
    });
    context.after(fixture.cleanup);
    const listing = await listNotificationSources(
      engineOptions(fixture, createRunner().runner),
    );

    assert.deepEqual(listing.sources, [
      {
        identifier: "",
        notifications: 3,
        latest: (30 + 978_307_200) * 1000,
        hasDeliveredArchive: false,
      },
    ]);
  },
);

const ok = (overrides = {}) => ({
  status: "ok",
  path: "/db",
  notifications: 0,
  apps: [],
  listRows: 0,
  remaining: 0,
  ...overrides,
});
const remoteOk = (overrides = {}) => ({
  status: "ok",
  path: "/remote",
  cleared: [],
  kept: 0,
  failures: [],
  backupFailures: 0,
  ...overrides,
});
const report = (database, remote, extra = {}) => ({
  scope: "all",
  database,
  remote,
  services: { status: "ran", refreshed: true, steps: [] },
  durationMs: 1,
  ...extra,
});

test("the summary counts notifications and apps", () => {
  const title = (database, remote, extra) =>
    summarize(report(database, remote, extra)).title;

  assert.equal(title(ok(), remoteOk()), "No notifications to clear");
  assert.equal(
    title(
      ok({
        notifications: 1,
        apps: [{ identifier: "com.a", notifications: 1 }],
      }),
      remoteOk(),
    ),
    "Cleared 1 notification",
  );
  assert.equal(
    title(
      ok({
        notifications: 7,
        apps: [
          { identifier: "com.a", notifications: 4 },
          { identifier: "com.b", notifications: 3 },
        ],
      }),
      remoteOk({ cleared: ["COM.A", "com.c"] }),
    ),
    "Cleared 7 notifications from 3 apps",
  );
  assert.equal(
    title(ok(), remoteOk({ cleared: ["com.a"] })),
    "Cleared notifications from 1 app",
  );
  assert.equal(
    title(ok(), remoteOk({ cleared: ["com.a", "com.b"] })),
    "Cleared notifications from 2 apps",
  );
  assert.equal(title(ok({ listRows: 2 }), remoteOk()), "Cleared notifications");
  assert.equal(
    title({ status: "absent" }, remoteOk({ cleared: ["com.a"] })),
    "Cleared notifications from 1 app",
  );
  assert.equal(
    title(ok({ remaining: 4 }), remoteOk(), { scope: "keep" }),
    "No notifications to clear · kept 4",
  );
  // Other apps' notifications are not "kept" when one app was cleared on request.
  assert.equal(
    title(
      ok({
        notifications: 2,
        remaining: 9,
        apps: [{ identifier: "com.a", notifications: 2 }],
      }),
      remoteOk(),
      {
        scope: "only",
      },
    ),
    "Cleared 2 notifications",
  );
});

test("cleared apps are listed busiest first with their counts", () => {
  const apps = (database, remote) => clearedApps(report(database, remote));

  assert.deepEqual(apps(ok(), remoteOk()), []);
  assert.deepEqual(
    apps(
      ok({
        notifications: 9,
        apps: [
          { identifier: "com.b", notifications: 2 },
          { identifier: "", notifications: 1 },
          { identifier: "com.a", notifications: 4 },
          { identifier: "", notifications: 2 },
        ],
      }),
      // An archive adds an app only when the database did not count it.
      remoteOk({ cleared: ["COM.A", "com.c"] }),
    ),
    [
      { identifier: "com.a", notifications: 4 },
      { identifier: "", notifications: 3 },
      { identifier: "com.b", notifications: 2 },
      { identifier: "com.c", notifications: 0 },
    ],
  );
  // A store that could not be cleared contributes nothing.
  assert.deepEqual(
    apps({ status: "busy", path: "/db" }, remoteOk({ cleared: ["com.a"] })),
    [{ identifier: "com.a", notifications: 0 }],
  );
  assert.deepEqual(apps(ok(), { status: "absent" }), []);
});

test("the breakdown gives each cleared app its own line", () => {
  const names = new Map([
    ["com.a", "Alpha"],
    ["com.b", "Beta"],
  ]);
  const nameOf = (identifier) =>
    names.get(identifier) ?? (identifier || "Unknown Source");

  assert.deepEqual(breakdownRows([], nameOf), []);
  assert.deepEqual(
    breakdownRows(
      [
        { identifier: "com.a", notifications: 4 },
        { identifier: "", notifications: 3 },
        { identifier: "com.b", notifications: 1 },
        // An archive carries no count, so the app is named without one.
        { identifier: "com.c", notifications: 0 },
      ],
      nameOf,
    ),
    [
      { name: "Alpha", identifier: "com.a", count: 4 },
      { name: "Unknown Source", identifier: "", count: 3 },
      { name: "Beta", identifier: "com.b", count: 1 },
      { name: "com.c", identifier: "com.c", count: 0 },
    ],
  );

  const many = Array.from({ length: 5 }, (_, index) => ({
    identifier: `com.app${index}`,
    notifications: 5 - index,
  }));
  // At the limit every app keeps its own line.
  assert.equal(breakdownRows(many, nameOf, 5).length, 5);
  // Past it, the last line adds up the apps that did not fit.
  assert.deepEqual(breakdownRows(many, nameOf, 3), [
    { name: "com.app0", identifier: "com.app0", count: 5 },
    { name: "com.app1", identifier: "com.app1", count: 4 },
    { name: "3 more apps", count: 6 },
  ]);
  assert.deepEqual(
    breakdownRows(
      many.map((app) => ({ ...app, notifications: 0 })),
      nameOf,
      3,
    ),
    [
      { name: "com.app0", identifier: "com.app0", count: 0 },
      { name: "com.app1", identifier: "com.app1", count: 0 },
      { name: "3 more apps", count: 0 },
    ],
  );
});

test("the summary never reports a failure as an empty store", () => {
  const outcome = (database, remote) =>
    summarize(report(database, remote)).outcome;

  assert.equal(
    outcome({ status: "denied", path: "/db" }, remoteOk()),
    "permission",
  );
  assert.equal(
    outcome(ok(), { status: "denied", path: "/remote" }),
    "permission",
  );
  assert.equal(
    outcome(
      ok(),
      remoteOk({
        failures: [{ file: "/remote/a", reason: "EPERM", denied: true }],
      }),
    ),
    "permission",
  );
  assert.equal(outcome({ status: "busy", path: "/db" }, remoteOk()), "busy");
  assert.equal(
    outcome(
      { status: "failed", path: "/db", reason: "disk I/O error" },
      remoteOk(),
    ),
    "failed",
  );
  assert.equal(
    outcome(
      { status: "unsupported", path: "/db", reason: "no record table" },
      remoteOk(),
    ),
    "unsupported",
  );
  assert.equal(
    outcome(ok(), { status: "failed", path: "/remote", reason: "EIO" }),
    "failed",
  );
  assert.equal(
    outcome(
      ok(),
      remoteOk({
        failures: [{ file: "/remote/a", reason: "ENOSPC", denied: false }],
      }),
    ),
    "failed",
  );
  assert.equal(
    outcome({ status: "absent" }, { status: "absent" }),
    "unsupported",
  );
  assert.equal(outcome({ status: "absent" }, remoteOk()), "empty");
  assert.equal(outcome(ok(), { status: "absent" }), "empty");

  const partial = summarize(
    report({ status: "busy", path: "/db" }, remoteOk({ cleared: ["com.a"] })),
  );
  assert.equal(
    partial.message,
    "Cleared notifications from 1 app, but not everything.",
  );
});

test("sqlite3 messages are shown without their boilerplate", () => {
  const reason = (stderr) =>
    describeFailure(
      { code: 1, stdout: "", stderr, timedOut: false },
      "sqlite3",
    );

  assert.equal(
    reason("Error: stepping, blocked by test (19)\n"),
    "blocked by test",
  );
  assert.equal(
    reason("Error: in prepare, file is not a database (26)\n"),
    "file is not a database",
  );
  assert.equal(
    reason("Runtime error near line 14: blocked by test (19)\n"),
    "blocked by test",
  );
  assert.equal(reason("\n  \n"), "sqlite3 exited with status 1");
});

test("an unreadable keep list stops the clear instead of emptying the list", () => {
  assert.deepEqual(parseKeepList(undefined), []);
  assert.deepEqual(parseKeepList("[]"), []);
  assert.deepEqual(parseKeepList('["com.a", "COM.A", " com.b "]'), [
    "com.a",
    "com.b",
  ]);
  for (const corrupt of [
    "[null,42]",
    '["com.a",3]',
    "",
    "{",
    "null",
    '"com.a"',
    '{"0":"com.a"}',
  ]) {
    assert.throws(() => parseKeepList(corrupt), /unreadable/);
  }
});

test("keeping and releasing an app edits the stored list", () => {
  const serializeKeepList = (ids, id, keep) =>
    updateRules(
      ids.map((identifier) => ({ identifier })),
      id,
      keep ? "always" : "remove",
    );
  assert.equal(serializeKeepList([], "com.a", true), '["com.a"]');
  assert.equal(serializeKeepList(["com.a"], "COM.A", true), '["COM.A"]');
  assert.equal(
    serializeKeepList(["com.a", "com.b"], "Com.A", false),
    '["com.b"]',
  );
  assert.equal(serializeKeepList(["com.a"], "com.c", false), '["com.a"]');
  assert.deepEqual(parseKeepList(serializeKeepList(["com.a"], "com.b", true)), [
    "com.a",
    "com.b",
  ]);
});

test("a listing problem is reported even when some rows could be read", () => {
  const listed = (database, remote) =>
    listingProblem({ database, remote, sources: [] });
  const databaseOk = { status: "ok", path: "/db", apps: [] };
  const remoteListed = (failures = []) => ({
    status: "ok",
    path: "/remote",
    sources: ["com.a"],
    failures,
  });

  assert.equal(listed(databaseOk, remoteListed()), undefined);
  assert.equal(listed({ status: "absent" }, remoteListed()), undefined);
  assert.equal(
    listed({ status: "denied", path: "/db" }, remoteListed()).outcome,
    "permission",
  );
  assert.equal(
    listed({ status: "busy", path: "/db" }, remoteListed()).outcome,
    "busy",
  );
  assert.equal(
    listed(
      { status: "failed", path: "/db", reason: "file is not a database" },
      remoteListed(),
    ).message,
    "file is not a database",
  );
  assert.equal(
    listed(
      databaseOk,
      remoteListed([{ file: "/remote/x", reason: "EACCES", denied: true }]),
    ).outcome,
    "permission",
  );
  assert.equal(
    listed(
      databaseOk,
      remoteListed([{ file: "/remote/x", reason: "EIO", denied: false }]),
    ).outcome,
    "failed",
  );
  assert.equal(
    listed({ status: "absent" }, { status: "absent" }).outcome,
    "unsupported",
  );
});
