import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { type TestContext } from "node:test";

import { readOpencodeAuthToken } from "./opencode-auth.ts";

// Table definition from OpenCode 2.6.7
const CREDENTIAL_TABLE = `CREATE TABLE credential (
  id text PRIMARY KEY, integration_id text, label text NOT NULL, value text NOT NULL, connector_id text,
  method_id text, active integer, time_created integer NOT NULL, time_updated integer NOT NULL
);`;

const originalAuthPath = process.env.TEST_OPENCODE_AUTH_PATH;
const originalDb = process.env.OPENCODE_DB;

// A credential without a key is one that another tool manages.
type Credential = { integration: string; key?: string; active: number | null; created: number };

function useOpencodeDir(
  t: TestContext,
  options: {
    authJson?: Record<string, string>;
    credentials?: Credential[];
    running?: boolean;
    imported?: boolean;
    dbName?: string;
  },
) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opencode-auth-"));
  process.env.TEST_OPENCODE_AUTH_PATH = path.join(dir, "auth.json");
  // Otherwise the tests read the developer's own database and print its keys when they fail.
  delete process.env.OPENCODE_DB;

  if (options.authJson) {
    const entries = Object.entries(options.authJson).map(([id, key]) => [id, { type: "api", key }]);
    fs.writeFileSync(path.join(dir, "auth.json"), JSON.stringify(Object.fromEntries(entries)));
  }

  const database = new DatabaseSync(path.join(dir, options.dbName ?? "opencode.db"));
  database.exec("PRAGMA journal_mode = WAL;");
  if (options.credentials) {
    database.exec(CREDENTIAL_TABLE);
    database.exec("CREATE TABLE migration (id TEXT PRIMARY KEY, time_completed INTEGER NOT NULL)");
    if (options.imported) {
      database.exec("INSERT INTO migration VALUES ('20260805200742_import_legacy_credentials', 1)");
    }
    const insert = database.prepare("INSERT INTO credential VALUES (?, ?, 'API key', ?, NULL, NULL, ?, ?, ?)");
    options.credentials.forEach(({ integration, key, active, created }, index) =>
      insert.run(
        `cred_${index}`,
        integration,
        JSON.stringify(key ? { type: "key", key } : { type: "external", methodID: "cli" }),
        active,
        created,
        created,
      ),
    );
  }
  // SQLite removes the -wal file when the last connection closes, as when OpenCode quits.
  if (!options.running) database.close();

  t.after(() => {
    if (options.running) database.close();
    if (originalAuthPath === undefined) delete process.env.TEST_OPENCODE_AUTH_PATH;
    else process.env.TEST_OPENCODE_AUTH_PATH = originalAuthPath;
    if (originalDb === undefined) delete process.env.OPENCODE_DB;
    else process.env.OPENCODE_DB = originalDb;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

test("reads a key saved by OpenCode 2.x when there is no auth.json", (t) => {
  useOpencodeDir(t, { credentials: [{ integration: "synthetic", key: "syn-key", active: 1, created: 1 }] });
  assert.equal(readOpencodeAuthToken("synthetic"), "syn-key");
  assert.equal(readOpencodeAuthToken("deepseek"), null);
});

test("reads the database while OpenCode has it open", (t) => {
  useOpencodeDir(t, {
    running: true,
    credentials: [{ integration: "synthetic", key: "syn-key", active: 1, created: 1 }],
  });
  assert.equal(readOpencodeAuthToken("synthetic"), "syn-key");
});

test("finds Kimi under its OpenCode 2.x name and under the name imported from auth.json", (t) => {
  const imported = { integration: "kimi-for-coding", key: "sk-kimi-old", active: null, created: 1 };
  useOpencodeDir(t, { credentials: [imported] });
  assert.equal(readOpencodeAuthToken("kimi-for-coding"), "sk-kimi-old");

  useOpencodeDir(t, {
    credentials: [imported, { integration: "kimi-code-plan-cn", key: "sk-kimi-new", active: 1, created: 2 }],
  });
  assert.equal(readOpencodeAuthToken("kimi-for-coding"), "sk-kimi-new");
});

test("uses the selected Kimi login even when it has the old name", (t) => {
  useOpencodeDir(t, {
    credentials: [
      { integration: "kimi-for-coding", key: "sk-kimi-old", active: 1, created: 1 },
      { integration: "kimi-code-plan-cn", key: "sk-kimi-new", active: 0, created: 2 },
    ],
  });
  assert.equal(readOpencodeAuthToken("kimi-for-coding"), "sk-kimi-old");
});

test("uses the credential selected in OpenCode, or the newest one when none is marked", (t) => {
  useOpencodeDir(t, {
    credentials: [
      { integration: "synthetic", key: "selected", active: 1, created: 1 },
      { integration: "synthetic", key: "newer", active: 0, created: 2 },
      { integration: "deepseek", key: "older", active: null, created: 1 },
      { integration: "deepseek", key: "newest", active: null, created: 2 },
    ],
  });
  assert.equal(readOpencodeAuthToken("synthetic"), "selected");
  assert.equal(readOpencodeAuthToken("deepseek"), "newest");
});

test("does not replace a selected login that has no token with another account", (t) => {
  useOpencodeDir(t, {
    authJson: { "kimi-for-coding": "outdated" },
    credentials: [
      { integration: "kimi-code-plan-cn", active: 1, created: 1 },
      { integration: "kimi-for-coding", key: "inactive", active: 0, created: 2 },
    ],
  });
  assert.equal(readOpencodeAuthToken("kimi-for-coding"), null);
});

test("prefers the database over an outdated auth.json", (t) => {
  useOpencodeDir(t, {
    authJson: { synthetic: "outdated" },
    credentials: [{ integration: "synthetic", key: "current", active: 1, created: 1 }],
  });
  assert.equal(readOpencodeAuthToken("synthetic"), "current");
});

test("still reads auth.json for OpenCode 1.x, whose credential table is missing or empty", (t) => {
  useOpencodeDir(t, { authJson: { synthetic: "v1-key" } });
  assert.equal(readOpencodeAuthToken("synthetic"), "v1-key");

  useOpencodeDir(t, { authJson: { synthetic: "v1-key" }, credentials: [] });
  assert.equal(readOpencodeAuthToken("synthetic"), "v1-key");
});

test("ignores auth.json after a logout once OpenCode has imported it", (t) => {
  useOpencodeDir(t, { imported: true, authJson: { synthetic: "logged-out" }, credentials: [] });
  assert.equal(readOpencodeAuthToken("synthetic"), null);

  useOpencodeDir(t, {
    imported: true,
    authJson: { synthetic: "logged-out", deepseek: "outdated" },
    credentials: [{ integration: "deepseek", key: "current", active: 1, created: 1 }],
  });
  assert.equal(readOpencodeAuthToken("synthetic"), null);
  assert.equal(readOpencodeAuthToken("deepseek"), "current");
});

test("does not fall back to auth.json while the database can't be read", (t) => {
  const dir = useOpencodeDir(t, {
    imported: true,
    authJson: { synthetic: "logged-out" },
    credentials: [{ integration: "deepseek", key: "current", active: 1, created: 1 }],
  });
  const dbPath = path.join(dir, "opencode.db");
  const lock = new DatabaseSync(dbPath);
  try {
    // An exclusive lock only keeps readers out in WAL mode when it is taken with this locking mode.
    lock.exec("PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE; UPDATE credential SET label = 'locked';");
    assert.equal(readOpencodeAuthToken("synthetic"), null);
    assert.equal(readOpencodeAuthToken("deepseek"), null);
  } finally {
    lock.close();
  }
  assert.equal(readOpencodeAuthToken("synthetic"), null);
  assert.equal(readOpencodeAuthToken("deepseek"), "current");

  fs.writeFileSync(dbPath, "not a database");
  assert.equal(readOpencodeAuthToken("synthetic"), null);
});

test("still reads auth.json for a credential table from before OpenCode stored the integration", (t) => {
  const dir = useOpencodeDir(t, { authJson: { synthetic: "v1-key" } });
  const database = new DatabaseSync(path.join(dir, "opencode.db"));
  database.exec("CREATE TABLE migration (id TEXT PRIMARY KEY, time_completed INTEGER NOT NULL)");
  database.exec(CREDENTIAL_TABLE.replace("integration_id text, ", ""));
  database.close();
  assert.equal(readOpencodeAuthToken("synthetic"), "v1-key");
});

test("is not affected by large credentials of other integrations", (t) => {
  useOpencodeDir(t, {
    imported: true,
    credentials: [
      { integration: "synthetic", key: "syn-key", active: 1, created: 1 },
      { integration: "other", key: "x".repeat(2 * 1024 * 1024), active: 1, created: 2 },
    ],
  });
  assert.equal(readOpencodeAuthToken("synthetic"), "syn-key");
});

test("follows OPENCODE_DB, relative to the data directory or absolute", (t) => {
  const dir = useOpencodeDir(t, {
    dbName: "work.db",
    credentials: [{ integration: "synthetic", key: "work", active: 1, created: 1 }],
  });
  assert.equal(readOpencodeAuthToken("synthetic"), null);
  process.env.OPENCODE_DB = "work.db";
  assert.equal(readOpencodeAuthToken("synthetic"), "work");
  process.env.OPENCODE_DB = path.join(dir, "work.db");
  assert.equal(readOpencodeAuthToken("synthetic"), "work");
});

test("follows XDG_DATA_HOME", (t) => {
  const previous = process.env.XDG_DATA_HOME;
  const dir = useOpencodeDir(t, {});
  delete process.env.TEST_OPENCODE_AUTH_PATH;
  process.env.XDG_DATA_HOME = dir;
  t.after(() => {
    if (previous === undefined) delete process.env.XDG_DATA_HOME;
    else process.env.XDG_DATA_HOME = previous;
  });
  fs.mkdirSync(path.join(dir, "opencode"));
  fs.writeFileSync(path.join(dir, "opencode", "auth.json"), JSON.stringify({ synthetic: { type: "api", key: "xdg" } }));
  assert.equal(readOpencodeAuthToken("synthetic"), "xdg");
});
