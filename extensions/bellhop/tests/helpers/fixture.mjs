import { execFile, execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { USERNOTED_DB_RELATIVE_PATH } from "../../src/lib/database.ts";
import { run } from "../../src/lib/exec.ts";
import {
  DELIVERED_PLIST_NAME,
  EMPTY_ARCHIVE,
  REMOTE_STORE_RELATIVE_PATH,
} from "../../src/lib/remote-store.ts";

export const SQLITE3 = [
  "/usr/bin/sqlite3",
  "/opt/homebrew/bin/sqlite3",
  "/usr/local/bin/sqlite3",
].find((candidate) => existsSync(candidate));

/** The usernoted schema as shipped since macOS 11. */
export const USERNOTED_SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE dbinfo (key INTEGER PRIMARY KEY, value BLOB);
CREATE TABLE app (app_id INTEGER PRIMARY KEY, identifier VARCHAR, badge INTEGER NULL);
CREATE UNIQUE INDEX app_identifier ON app (identifier);
CREATE TABLE record (rec_id INTEGER PRIMARY KEY, app_id INTEGER, uuid BLOB, data BLOB, request_date REAL,
  request_last_date REAL, delivered_date REAL, presented Bool, style INTEGER, snooze_fire_date REAL);
CREATE UNIQUE INDEX record_uuid ON record (uuid);
CREATE INDEX record_app_id ON record (app_id);
CREATE TABLE requests (app_id INTEGER PRIMARY KEY, list BLOB);
CREATE TABLE delivered (app_id INTEGER PRIMARY KEY, list BLOB);
CREATE TABLE displayed (app_id INTEGER PRIMARY KEY, list BLOB);
CREATE TABLE snoozed (app_id INTEGER PRIMARY KEY, list BLOB);
CREATE TABLE categories (app_id INTEGER PRIMARY KEY, categories BLOB);
`;

// Synthetic payload with the same binary plist header as a delivered archive.
export function fakeArchive(size) {
  const bytes = Buffer.alloc(size, 0x41);
  bytes.write("bplist00");
  return bytes;
}

export function sql(dbPath, statements) {
  return execFileSync(
    SQLITE3,
    ["-batch", "-noheader", "-list", "-init", "/dev/null", dbPath, statements],
    {
      encoding: "utf8",
    },
  ).trim();
}

export function count(dbPath, table, where = "") {
  return Number.parseInt(
    sql(dbPath, `SELECT COUNT(*) FROM ${table} ${where};`),
    10,
  );
}

/**
 * Builds a throwaway home folder holding both notification stores.
 *
 * @param {object} [options]
 * @param {Record<string, number>} [options.apps] identifier → notification count; `null` skips the database
 * @param {Record<string, number>} [options.archives] folder → archive size in bytes (0 writes an empty archive)
 * @param {string} [options.schema] SQL that builds the whole database, replacing the default schema and rows
 * @param {string} [options.dbPath] where to create the database instead of the modern location
 */
export function createFixtureHome(options = {}) {
  const root = mkdtempSync(path.join(tmpdir(), "bellhop-fixture-"));
  const home = path.join(root, "home");
  mkdirSync(home, { recursive: true });

  const apps =
    options.apps === undefined
      ? { "com.example.mail": 3, "com.example.chat": 2 }
      : options.apps;
  const dbPath = options.dbPath ?? path.join(home, USERNOTED_DB_RELATIVE_PATH);
  if (options.schema) {
    // A custom schema brings its own rows.
    mkdirSync(path.dirname(dbPath), { recursive: true });
    sql(dbPath, options.schema);
  } else if (apps !== null) {
    mkdirSync(path.dirname(dbPath), { recursive: true });
    const statements = [USERNOTED_SCHEMA];
    Object.entries(apps).forEach(([identifier, notifications], index) => {
      const appId = index + 1;
      const quoted = identifier.replaceAll("'", "''");
      statements.push(
        `INSERT INTO app (app_id, identifier) VALUES (${appId}, '${quoted}');`,
        `INSERT INTO delivered (app_id, list) VALUES (${appId}, x'00');`,
        `INSERT INTO displayed (app_id, list) VALUES (${appId}, x'00');`,
        `INSERT INTO requests (app_id, list) VALUES (${appId}, x'00');`,
      );
      for (let item = 0; item < notifications; item += 1) {
        // Core Data timestamps: seconds since 2001-01-01.
        statements.push(
          `INSERT INTO record (app_id, uuid, data, delivered_date) VALUES (${appId}, randomblob(16), x'00', ${700_000_000 + appId * 100 + item});`,
        );
      }
    });
    sql(dbPath, statements.join("\n"));
  }

  const remoteRoot = path.join(home, REMOTE_STORE_RELATIVE_PATH);
  const archives = options.archives ?? {
    "com.example.mail": 600,
    "com.example.idle": 0,
  };
  for (const [folder, size] of Object.entries(archives)) {
    mkdirSync(path.join(remoteRoot, folder), { recursive: true });
    writeFileSync(
      archivePath(home, folder),
      size > 0 ? fakeArchive(size) : EMPTY_ARCHIVE,
    );
  }

  return {
    root,
    home,
    dbPath,
    remoteRoot,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

export function archivePath(home, folder) {
  return path.join(
    home,
    REMOTE_STORE_RELATIVE_PATH,
    folder,
    DELIVERED_PLIST_NAME,
  );
}

/**
 * Runs sqlite3 for real and records every subprocess. Service commands are
 * answered by `respond` (success by default) so no test touches launchd.
 */
export function createRunner(respond = () => ({ code: 0 })) {
  const calls = [];
  const runner = async (file, args, runOptions) => {
    calls.push({ file, args: [...args] });
    if (file === SQLITE3) return run(file, args, runOptions);
    return {
      code: 0,
      stdout: "",
      stderr: "",
      timedOut: false,
      ...respond(file, args),
    };
  };
  return { runner, calls };
}

/**
 * Like `createRunner`, but its sqlite3 keeps executing a script after a
 * statement fails, as the sqlite3 shipped with macOS does. Stock sqlite3
 * behaves that way when the script arrives on standard input without -bail,
 * which lets every platform test against both behaviours.
 */
export function createKeepGoingRunner() {
  const calls = [];
  const runner = (file, args, runOptions) => {
    calls.push({ file, args: [...args] });
    if (file !== SQLITE3) {
      return Promise.resolve({
        code: 0,
        stdout: "",
        stderr: "",
        timedOut: false,
      });
    }
    const flags = args.slice(0, -1).filter((flag) => flag !== "-bail");
    return new Promise((resolve) => {
      const child = execFile(
        file,
        flags,
        { encoding: "utf8", timeout: runOptions?.timeoutMs ?? 5000 },
        (error, stdout, stderr) =>
          resolve({
            code: !error
              ? 0
              : typeof error.code === "number"
                ? error.code
                : null,
            stdout,
            stderr,
            timedOut: error?.killed === true,
          }),
      );
      child.stdin.end(args.at(-1));
    });
  };
  return { runner, calls };
}

/** Engine options that keep a run inside the fixture. */
export function engineOptions(fixture, runner, extra = {}) {
  return {
    home: fixture.home,
    runner,
    sqlite3Path: SQLITE3,
    uid: 501,
    resolveLegacyDirectory: async () => null,
    ...extra,
  };
}
