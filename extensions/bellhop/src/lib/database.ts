import { access, constants } from "node:fs/promises";
import path from "node:path";
import { describeFailure, type Runner, type RunResult } from "./exec.ts";
import type { AppScope } from "./identifiers.ts";

/** macOS 15 and later keep the usernoted store in a group container. */
export const USERNOTED_DB_RELATIVE_PATH =
  "Library/Group Containers/group.com.apple.usernoted/db2/db";

/** macOS 11 to 14 keep it under the per-user Darwin directory instead. */
export const LEGACY_DB_RELATIVE_PATH = "com.apple.notificationcenter/db2/db";

/**
 * Use the system SQLite client directly, independent of the interactive shell and its
 * search path.
 */
export const DEFAULT_SQLITE3_PATH = "/usr/bin/sqlite3";
/** Bound time spent waiting for a competing writer before reporting the database as busy. */
export const DEFAULT_BUSY_TIMEOUT_MS = 1000;

/** How long the post-commit WAL checkpoint may wait behind another reader. */
const CHECKPOINT_BUSY_TIMEOUT_MS = 250;

/** ASCII unit separator: cannot occur in an app identifier. */
const FIELD_SEPARATOR = "\x1f";

/** Seconds between the Unix epoch and the Core Data epoch (2001-01-01). */
const CORE_DATA_EPOCH_OFFSET_SECONDS = 978_307_200;

/**
 * An aggregate from the record table. The source identifier may be empty for orphaned
 * app IDs.
 */
export type AppCount = {
  /** Identifier from the store's `app` table; empty when it is unknown. */
  identifier: string;
  notifications: number;
  /** Most recent delivery, in milliseconds since the Unix epoch. */
  latest?: number;
};

/**
 * Classify absence independently of denial, lock contention, unexpected layout and
 * runtime failures.
 */
export type DatabaseFailure =
  | { status: "absent" }
  | { status: "denied"; path: string }
  | { status: "busy"; path: string }
  | { status: "unsupported"; path: string; reason: string }
  | { status: "failed"; path: string; reason: string };

/**
 * A successful result is backed by the trigger marker. Counts describe exactly the rows
 * targeted by that statement.
 */
export type DatabaseOutcome =
  | {
      status: "ok";
      path: string;
      /** Rows removed from `record`: one per notification. */
      notifications: number;
      apps: AppCount[];
      /** Per-app bookkeeping rows removed from `delivered` and `displayed`. */
      listRows: number;
      /** Notifications left in the store, such as those of kept apps. */
      remaining: number;
    }
  | DatabaseFailure;

/**
 * Read-only aggregate results or an explicit failure. An inaccessible store is never an
 * empty list.
 */
export type DatabaseListing =
  | { status: "ok"; path: string; apps: AppCount[] }
  | DatabaseFailure;

/**
 * Filesystem and subprocess dependencies shared by listing and clearing. Tests supply a
 * disposable home and runner.
 */
export type DatabaseOptions = {
  home: string;
  runner: Runner;
  sqlite3Path?: string;
  busyTimeoutMs?: number;
  /**
   * Resolves the per-user Darwin directory that holds the store on macOS 14
   * and earlier. Only consulted when the modern location does not exist.
   */
  resolveLegacyDirectory?: () => Promise<string | null>;
};

/** Recognized table and column names returned by the read-only schema probe. */
type Schema = Map<string, Set<string>>;

/**
 * Validated path and schema for planning. No SQLite connection or lock survives the
 * probe.
 */
interface OpenedStore {
  status: "found";
  path: string;
  schema: Schema;
}

/**
 * Location resolution alone does not guarantee that the schema is safe for the requested
 * operation.
 */
type Located = { status: "found"; path: string } | DatabaseFailure;

const TABLES_OF_INTEREST = ["record", "app", "delivered", "displayed"] as const;

/** Values bound once to the INSERT that fires the trigger. */
interface ClearBindings {
  targets: string[];
  archived: string[];
  cutoff: number;
}

/**
 * An exclusive Unix-millisecond cutoff and the opaque archives that prevent dating an
 * entire app.
 */
export interface AgeFilter {
  before: number;
  archived: string[];
}

/**
 * Execute the checked plan once. The marker, not process exit status, decides whether
 * every SQL delete committed.
 */
export async function clearDatabase(
  options: DatabaseOptions,
  opened: OpenedStore,
  scope: AppScope,
  age?: AgeFilter,
): Promise<DatabaseOutcome> {
  const plan = buildClearSql(opened.schema, scope, age);
  if (!plan.ok)
    return { status: "unsupported", path: opened.path, reason: plan.reason };

  const result = await runSql(
    options,
    opened.path,
    plan.sql,
    false,
    plan.bindings ? bindingArguments(plan.bindings) : [],
  );
  const rows = parseRows(result.stdout);

  // The marker row is written by the same statement that deletes, so it
  // exists only if every delete took effect. The exit status proves nothing:
  // the sqlite3 shipped with macOS keeps running a script after a statement
  // fails, and the checkpoint that follows the clear is best-effort.
  if (!rows.some((row) => row[0] === "k"))
    return classifySqliteFailure(result, opened.path, options);

  const listRowsByTable = new Map<string, number>();
  const apps: AppCount[] = [];
  let remaining = 0;
  for (const row of rows) {
    if (row.length < 3) continue;
    const [tag, name, value] = row;
    if (tag === "x") listRowsByTable.set(name, toCount(value));
    if (tag === "r") remaining = toCount(value);
    if (tag === "c" && toCount(value) > 0) {
      apps.push({ identifier: name, notifications: toCount(value) });
    }
  }

  return {
    status: "ok",
    path: opened.path,
    notifications: apps.reduce((sum, app) => sum + app.notifications, 0),
    apps: sortApps(apps),
    listRows: [...listRowsByTable.values()].reduce((sum, n) => sum + n, 0),
    remaining,
  };
}

/**
 * Read counts and maximum delivery dates without requesting write access or decoding
 * notification payloads.
 */
export async function listDatabaseApps(
  options: DatabaseOptions,
): Promise<DatabaseListing> {
  const opened = await openStore(options, "read");
  if (opened.status !== "found") return opened;

  const result = await runSql(
    options,
    opened.path,
    buildListSql(opened.schema),
    true,
  );
  if (result.code !== 0)
    return classifySqliteFailure(result, opened.path, options);

  const apps: AppCount[] = [];
  for (const row of parseRows(result.stdout)) {
    if (row[0] !== "a" || row.length < 4) continue;
    const notifications = toCount(row[2]);
    if (notifications === 0) continue;
    const deliveredAt = Number.parseFloat(row[3]);
    const latest =
      Number.isFinite(deliveredAt) && deliveredAt > 0
        ? Math.round((deliveredAt + CORE_DATA_EPOCH_OFFSET_SECONDS) * 1000)
        : undefined;
    apps.push({ identifier: row[1], notifications, latest });
  }
  return { status: "ok", path: opened.path, apps: sortApps(apps) };
}

/**
 * Builds the SQL that clears the store.
 *
 * Every delete, and every count reported back, happens inside one trigger
 * fired by a single INSERT. SQLite runs a statement and the triggers it fires
 * atomically, so either all of it takes effect or none does. An explicit
 * BEGIN ... COMMIT cannot give that guarantee here: the sqlite3 shipped with
 * macOS carries on after a failed statement and would reach the COMMIT.
 *
 * Statements are derived from the tables and columns that actually exist, so
 * a macOS update that drops an optional table degrades gracefully.
 */
export function buildClearSql(
  schema: Schema,
  scope: AppScope,
  age?: AgeFilter,
):
  | { ok: true; sql: string; bindings?: ClearBindings }
  | { ok: false; reason: string } {
  if (
    !schema.get("record")?.has("rec_id") ||
    !schema.get("record")?.has("app_id")
  ) {
    return {
      ok: false,
      reason: "The notification database has no recognized record table.",
    };
  }

  if ((scope.mode !== "all" || age) && !canResolveApps(schema)) {
    // Refuse rather than clear more than was asked for.
    return {
      ok: false,
      reason: "Apps cannot be matched in this notification database layout.",
    };
  }

  if (
    age &&
    (!supportsAgeFilter(schema) ||
      !Number.isSafeInteger(age.before) ||
      age.before <= CORE_DATA_EPOCH_OFFSET_SECONDS * 1000 ||
      age.before > Date.now())
  ) {
    return {
      ok: false,
      reason: "Cannot safely determine which notifications are old enough.",
    };
  }
  // Freeze eligible app IDs inside the same statement as all three deletes.
  // An opaque list cannot be split safely between new and old deliveries.
  const eligibility = age ? [eligibleAppsSql()] : [];
  const bindings =
    scope.mode === "all" && !age
      ? undefined
      : {
          targets: scope.mode === "all" ? [] : scope.identifiers,
          archived: age?.archived ?? [],
          cutoff: age ? age.before / 1000 - CORE_DATA_EPOCH_OFFSET_SECONDS : 0,
        };
  // SQLite disallows host parameters in trigger bodies. Bind to the new
  // row instead. Missing bindings or malformed JSON must abort the INSERT
  // before its AFTER trigger, even if the CLI keeps going after an error.
  const runTable = bindings
    ? "CREATE TEMP TABLE clear_run (id INTEGER, targets TEXT NOT NULL CHECK(json_type(targets)='array'), archived TEXT NOT NULL CHECK(json_type(archived)='array'), cutoff REAL NOT NULL CHECK(typeof(cutoff)='real'));"
    : "CREATE TEMP TABLE clear_run (id INTEGER);";
  const fire = bindings
    ? "INSERT INTO clear_run VALUES (1, CAST(@targets AS TEXT), CAST(@archived AS TEXT), @cutoff);"
    : "INSERT INTO clear_run VALUES (1);";
  const condition = scopeCondition(scope);
  const where = age
    ? ` WHERE app_id IN (SELECT app_id FROM eligible_apps)${condition ? " AND (" + condition + ")" : ""}`
    : condition
      ? " WHERE " + condition
      : "";
  const listTables = ["delivered", "displayed"].filter((table) => {
    const columns = schema.get(table);
    // A list table that cannot be scoped by app is left alone, not emptied.
    return columns && (scope.mode === "all" || columns.has("app_id"));
  });

  const statements = [
    // Setting temp_store drops sqlite3's temporary parameter table. Only
    // unbound clears can safely change it after CLI options have run.
    ...(bindings ? [] : ["PRAGMA temp_store = MEMORY;"]),
    "CREATE TEMP TABLE clear_report (tag TEXT, name TEXT, n INTEGER);",
    runTable,
    ...(age
      ? ["CREATE TEMP TABLE eligible_apps (app_id INTEGER PRIMARY KEY);"]
      : []),
    "CREATE TEMP TRIGGER clear_stores AFTER INSERT ON clear_run BEGIN",
    ...eligibility,
    `  INSERT INTO clear_report ${countSelect("c", schema, "")}${where}${groupBy(schema)};`,
    ...listTables.map(
      (table) =>
        `  INSERT INTO clear_report SELECT 'x', '${table}', COUNT(*) FROM ${table}${where};`,
    ),
    `  DELETE FROM record${where};`,
    ...listTables.map((table) => `  DELETE FROM ${table}${where};`),
    "  INSERT INTO clear_report SELECT 'r', '', COUNT(*) FROM record;",
    "  INSERT INTO clear_report VALUES ('k', '', 0);",
    "END;",
    fire,
    "SELECT tag, name, n FROM clear_report;",
    `PRAGMA busy_timeout = ${CHECKPOINT_BUSY_TIMEOUT_MS};`,
    "PRAGMA wal_checkpoint(TRUNCATE);",
  ];
  return { ok: true, sql: statements.join("\n"), bindings };
}

/** Build a metadata-only query. Treat a missing delivery column as an unknown timestamp. */
export function buildListSql(schema: Schema): string {
  const latest = schema.get("record")?.has("delivered_date")
    ? "COALESCE(MAX(delivered_date), 0)"
    : "0";
  return `${countSelect("a", schema, `, ${latest}`)}${groupBy(schema)};`;
}

/**
 * Translate stderr, stdout and execution timeouts into actionable results without
 * claiming an empty store.
 */
export function classifySqliteFailure(
  result: RunResult,
  dbPath: string,
  options: Pick<DatabaseOptions, "sqlite3Path"> = {},
): DatabaseFailure {
  const text = `${result.stderr}\n${result.stdout}`.toLowerCase();
  if (
    /authorization denied|operation not permitted|permission denied|readonly database/.test(
      text,
    )
  ) {
    return { status: "denied", path: dbPath };
  }
  if (
    result.timedOut ||
    /database is locked|database is busy|database table is locked/.test(text)
  ) {
    return { status: "busy", path: dbPath };
  }
  return {
    status: "failed",
    path: dbPath,
    reason: describeFailure(
      result,
      options.sqlite3Path ?? DEFAULT_SQLITE3_PATH,
    ),
  };
}

/**
 * Resolve the older per-user Darwin directory lazily. Reject failed lookups and relative
 * paths.
 */
export function defaultLegacyDirectoryResolver(
  runner: Runner,
): () => Promise<string | null> {
  return async () => {
    const result = await runner("/usr/bin/getconf", ["DARWIN_USER_DIR"], {
      timeoutMs: 2000,
    });
    const directory = result.stdout.trim();
    return result.code === 0 && path.isAbsolute(directory) ? directory : null;
  };
}

/**
 * Locate and inspect the known tables in read-only mode. Require filesystem write access
 * only when preparing a clear.
 */
export async function openStore(
  options: DatabaseOptions,
  mode: "read" | "clear" = "clear",
): Promise<OpenedStore | DatabaseFailure> {
  const required =
    mode === "read" ? constants.R_OK : constants.R_OK | constants.W_OK;
  const located = await locateDatabase(options, required);
  if (located.status !== "found") return located;

  const tables = TABLES_OF_INTEREST.map((table) => `'${table}'`).join(", ");
  const result = await runSql(
    options,
    located.path,
    `SELECT 's', m.name, p.name FROM sqlite_master AS m JOIN pragma_table_info(m.name) AS p WHERE m.type = 'table' AND m.name IN (${tables});`,
    true,
  );
  if (result.code !== 0)
    return classifySqliteFailure(result, located.path, options);

  const schema: Schema = new Map();
  for (const row of parseRows(result.stdout)) {
    if (row[0] !== "s" || row.length < 3) continue;
    const columns = schema.get(row[1]) ?? new Set<string>();
    columns.add(row[2]);
    schema.set(row[1], columns);
  }
  if (
    !schema.get("record")?.has("rec_id") ||
    !schema.get("record")?.has("app_id")
  ) {
    return {
      status: "unsupported",
      path: located.path,
      reason: "The notification database has no recognized record table.",
    };
  }
  return { status: "found", path: located.path, schema };
}

/**
 * Try the older location exclusively on absence. A denied modern store must not trigger
 * a fallback.
 */
async function locateDatabase(
  options: DatabaseOptions,
  required: number,
): Promise<Located> {
  const modern = await probe(
    path.join(options.home, USERNOTED_DB_RELATIVE_PATH),
    required,
  );
  if (modern.status !== "absent") return modern;

  const resolveLegacyDirectory =
    options.resolveLegacyDirectory ??
    defaultLegacyDirectoryResolver(options.runner);
  const legacyDirectory = await resolveLegacyDirectory();
  if (!legacyDirectory) return { status: "absent" };
  return probe(path.join(legacyDirectory, LEGACY_DB_RELATIVE_PATH), required);
}

/**
 * Distinguish missing files from access failures before sqlite3 has an opportunity to
 * create a database.
 */
async function probe(dbPath: string, required: number): Promise<Located> {
  try {
    await access(dbPath, required);
    return { status: "found", path: dbPath };
  } catch (error) {
    const code = errorCode(error);
    if (code === "ENOENT" || code === "ENOTDIR") return { status: "absent" };
    // macOS answers EPERM when Full Disk Access is missing.
    if (code === "EPERM" || code === "EACCES")
      return { status: "denied", path: dbPath };
    return {
      status: "failed",
      path: dbPath,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Read the live store in place with a bounded lock wait. The shared reader
 * behind useSQL and executeSQL in @raycast/utils 2.3.3 can copy a busy
 * database to disk, including private payloads absent from our SELECT, and
 * omit pending WAL changes. It offers no switch to disable that fallback.
 * Keep schema checks and listings read-only and surface contention as busy.
 * Only the separate atomic clear statement receives mutation bindings.
 */
function runSql(
  options: DatabaseOptions,
  dbPath: string,
  sql: string,
  readOnly: boolean,
  parameters: string[] = [],
): Promise<RunResult> {
  const busyTimeoutMs = options.busyTimeoutMs ?? DEFAULT_BUSY_TIMEOUT_MS;
  return options.runner(
    options.sqlite3Path ?? DEFAULT_SQLITE3_PATH,
    [
      "-batch",
      ...(readOnly ? ["-readonly"] : []),
      "-bail",
      "-noheader",
      "-list",
      "-separator",
      FIELD_SEPARATOR,
      // Ignore ~/.sqliterc so a personal shell configuration (headers, box
      // mode, echo) can never change the output this module parses.
      "-init",
      "/dev/null",
      "-cmd",
      `.timeout ${busyTimeoutMs}`,
      ...parameters,
      dbPath,
      sql,
    ],
    { timeoutMs: busyTimeoutMs + CHECKPOINT_BUSY_TIMEOUT_MS + 4000 },
  );
}

/** Check the join keys needed to translate an identifier into the correct record rows. */
export function canResolveApps(schema: Schema): boolean {
  const app = schema.get("app");
  return Boolean(
    app?.has("app_id") &&
    app.has("identifier") &&
    schema.get("record")?.has("app_id"),
  );
}

/** Emit a tagged aggregate. Missing app metadata maps to the shared unattributed source. */
function countSelect(
  tag: string,
  schema: Schema,
  extraColumns: string,
): string {
  const name = canResolveApps(schema)
    ? "COALESCE((SELECT identifier FROM app WHERE app.app_id = record.app_id), '')"
    : "''";
  return `SELECT '${tag}', ${name}, COUNT(*)${extraColumns} FROM record`;
}

/** Count by app ID only where that column is available. */
function groupBy(schema: Schema): string {
  return schema.get("record")?.has("app_id") ? " GROUP BY app_id" : "";
}

/**
 * Require dates and a scope key on every participating list table before attempting
 * age-based deletion.
 */
export function supportsAgeFilter(schema: Schema): boolean {
  return (
    canResolveApps(schema) &&
    Boolean(schema.get("record")?.has("delivered_date")) &&
    ["delivered", "displayed"].every(
      (table) => !schema.has(table) || schema.get(table)?.has("app_id"),
    )
  );
}

/**
 * Freeze eligible IDs inside the deletion trigger. A single recent, undated or archived
 * delivery vetoes the entire sender.
 */
function eligibleAppsSql(): string {
  // Group by identifier, since the same app can have several differently cased IDs.
  return `  INSERT INTO eligible_apps
    SELECT DISTINCT app_id FROM app
    WHERE app_id IN (SELECT app_id FROM record)
      AND identifier COLLATE NOCASE NOT IN (SELECT value FROM json_each(NEW.archived))
      AND identifier COLLATE NOCASE IN (
        SELECT identifier FROM app JOIN record USING (app_id)
        WHERE length(trim(identifier)) > 0
        GROUP BY identifier COLLATE NOCASE
        HAVING MIN(CASE WHEN typeof(delivered_date) IN ('real','integer')
          AND delivered_date > 0 AND delivered_date < NEW.cutoff THEN 1 ELSE 0 END) = 1
      );`;
}

/**
 * Return a predicate over NEW.targets. The identifiers themselves are supplied
 * separately through SQLite bindings.
 */
function scopeCondition(scope: AppScope): string {
  if (scope.mode === "all") return "";
  if (scope.identifiers.length === 0) return scope.mode === "only" ? "0" : "";

  const matching =
    "SELECT app_id FROM app WHERE app_id IS NOT NULL AND identifier COLLATE NOCASE IN (SELECT value FROM json_each(NEW.targets))";
  return scope.mode === "only"
    ? `app_id IN (${matching})`
    : `app_id IS NULL OR app_id NOT IN (${matching})`;
}

/** Use the sqlite3 parameter API. Encoding JSON as a hex blob prevents the
 * shell's dot-command parser from interpreting quotes or backslashes in IDs. */
function bindingArguments(values: ClearBindings): string[] {
  const blob = (ids: string[]): string =>
    Buffer.from(JSON.stringify(ids), "utf8").toString("hex");
  return [
    "-cmd",
    ".parameter init",
    "-cmd",
    `.parameter set @targets X'${blob(values.targets)}'`,
    "-cmd",
    `.parameter set @archived X'${blob(values.archived)}'`,
    "-cmd",
    `.parameter set @cutoff ${values.cutoff}`,
  ];
}

/**
 * Split the fixed-field protocol without stripping empty identifiers or conflating a
 * blank row with a result.
 */
function parseRows(stdout: string): string[][] {
  return stdout
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => line.replace(/\r$/, "").split(FIELD_SEPARATOR));
}

/**
 * Decode a nonnegative SQLite count. Diagnostic rows use the same separator but are
 * never displayed as app counts.
 */
function toCount(value: string): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Sort by volume with an identifier tie-breaker, keeping app order stable across
 * identical reads.
 */
function sortApps(apps: AppCount[]): AppCount[] {
  return apps.sort(
    (left, right) =>
      right.notifications - left.notifications ||
      left.identifier.localeCompare(right.identifier),
  );
}

/**
 * Narrow a filesystem exception before deciding if fallback to the older database
 * location is safe.
 */
function errorCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error
    ? String(error.code)
    : undefined;
}
