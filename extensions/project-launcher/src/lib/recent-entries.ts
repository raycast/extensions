import { existsSync } from "fs";
import { readFile } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { executeSQL } from "@raycast/utils";
import { projectId, remoteProjectId, type ProjectKind, type RemoteTarget } from "../core/project";
import type { RemoveOutcome } from "../sources/types";

/** A project path found in an editor's history, ordered by recency. */
export interface RecentEntry {
  /** Absolute local path, or the path on the remote machine. */
  path: string;
  kind: ProjectKind;
  /** 0 is the most recently opened entry of this source. */
  rank: number;
  /** Set when the entry is a remote workspace (SSH, WSL, container). */
  remote?: RemoteTarget;
  /** URI exactly as the editor stored it, needed to locate the entry on removal. */
  storedUri: string;
}

/** Where the history comes from: only database entries can be written back. */
export type RecentOrigin = "database" | "storage";

export interface RecentHistory {
  entries: RecentEntry[];
  origin: RecentOrigin;
}

/**
 * Keys used by VS Code and its forks. Newer builds write `recently.opened`,
 * older Electron-main builds wrote `history.recentlyOpenedPathsList`.
 */
const RECENT_STORAGE_KEYS = ["recently.opened", "history.recentlyOpenedPathsList"] as const;

/** Guards against pathological histories; plenty for a launcher. */
const MAX_ENTRIES = 200;

interface StoredEntry {
  folderUri?: string;
  fileUri?: string;
  workspace?: { configPath?: string };
}

interface StoredBackup {
  folders?: StoredEntry[];
  workspaces?: StoredEntry[];
}

interface StoredState {
  backupWorkspaces?: StoredBackup;
  profileAssociations?: { workspaces?: Record<string, string> };
}

interface DatabaseRow {
  key: string;
  value: string;
}

type RecentStorageKey = (typeof RECENT_STORAGE_KEYS)[number];

/** The recent list as persisted, together with the key holding it. */
interface DatabaseHistory {
  entries: StoredEntry[];
  storageKey: RecentStorageKey;
}

type SqliteStatement = {
  all: (...params: (string | number)[]) => unknown[];
  run: (...params: (string | number)[]) => unknown;
};

type SqliteDatabase = {
  prepare: (sql: string) => SqliteStatement;
  exec: (sql: string) => void;
  close: () => void;
};

type SqliteConstructor = new (file: string, options?: { readOnly?: boolean }) => SqliteDatabase;

/**
 * Reads the recent projects of an editor.
 *
 * The list lives in one of two places depending on the editor version:
 * 1. a state database (`state.vscdb`, table `ItemTable`), either in
 *    `globalStorage` or in the build's shared data directory, or
 * 2. `globalStorage/storage.json`, where the list is implied by the order of
 *    `profileAssociations.workspaces` (most recently opened last) and by the
 *    windows that are currently open (`backupWorkspaces`).
 *
 * `sharedDatabases` lists the shared locations to try before the local one.
 */
export async function readRecentEntries(storageDir: string, sharedDatabases: string[] = []): Promise<RecentEntry[]> {
  return (await readRecentHistory(storageDir, sharedDatabases)).entries;
}

/** Same as `readRecentEntries`, also reporting whether the list can be written. */
export async function readRecentHistory(storageDir: string, sharedDatabases: string[] = []): Promise<RecentHistory> {
  let databaseError: unknown;

  try {
    const found = await findDatabaseHistory(storageDir, sharedDatabases);
    if (found) {
      return { entries: toRecentEntries(found.history.entries), origin: "database" };
    }
  } catch (error) {
    // The database exists but cannot be read: `storage.json` may still hold the
    // list, so keep going and only report the failure when nothing is left.
    databaseError = error;
  }

  if (!existsSync(storageDir)) {
    if (databaseError) {
      throw databaseError;
    }

    return { entries: [], origin: "storage" };
  }

  const derived = await readFromStorageJson(path.join(storageDir, "storage.json"));
  if (derived.length === 0 && databaseError) {
    throw databaseError;
  }

  return { entries: toRecentEntries(derived), origin: "storage" };
}

/**
 * Deletes a project from the editor's recent list.
 *
 * The list is filtered inside the write transaction, against the row that is on
 * disk at that moment, so an entry the editor added in between is still kept.
 * Entries derived from `storage.json` cannot be removed: the editor rebuilds
 * them from its own profile and window state.
 */
export async function removeRecentEntry(
  storageDir: string,
  targetId: string,
  sharedDatabases: string[] = [],
): Promise<RemoveOutcome> {
  const found = await findDatabaseHistory(storageDir, sharedDatabases);
  if (!found) {
    return "unsupported";
  }

  const removed = await writeStoredEntries(found.databasePath, found.history.storageKey, (entries) => {
    const target = toRecentEntries(entries).find((entry) => recentEntryId(entry) === targetId);
    if (!target) {
      return undefined;
    }

    const remaining = entries.filter((entry) => storedEntryUri(entry) !== target.storedUri);
    return remaining.length === entries.length ? undefined : remaining;
  });

  return removed ? "removed" : "not-found";
}

/** Identity of a stored entry, matching `Project.id` for the same project. */
export function recentEntryId(entry: RecentEntry): string {
  return entry.remote ? remoteProjectId(entry.remote.uri) : projectId(entry.path);
}

interface FoundHistory {
  databasePath: string;
  history: DatabaseHistory;
}

/**
 * Locates the database holding the recent list. Shared data is checked first:
 * when a build migrated to it, the copy in `globalStorage` is stale.
 */
async function findDatabaseHistory(storageDir: string, sharedDatabases: string[]): Promise<FoundHistory | undefined> {
  let readError: unknown;

  for (const databasePath of [...sharedDatabases, path.join(storageDir, "state.vscdb")]) {
    if (!existsSync(databasePath)) {
      continue;
    }

    try {
      const history = await readFromStateDatabase(databasePath);
      if (history) {
        return { databasePath, history };
      }
    } catch (error) {
      // Keep looking: another location may still be readable.
      readError ??= error;
    }
  }

  if (readError) {
    throw readError;
  }

  return undefined;
}

async function readFromStateDatabase(databasePath: string): Promise<DatabaseHistory | undefined> {
  if (!existsSync(databasePath)) {
    return undefined;
  }

  const placeholders = RECENT_STORAGE_KEYS.map((key) => `'${key}'`).join(", ");
  const rows = await queryDatabase(databasePath, `SELECT key, value FROM ItemTable WHERE key IN (${placeholders})`);

  // Prefer the modern key when both are present.
  for (const storageKey of RECENT_STORAGE_KEYS) {
    const row = rows.find((candidate) => candidate.key === storageKey);
    if (!row) {
      continue;
    }

    const entries = parseEntryArray(row.value);
    // An empty list is a real history: the user removed their last project.
    // Only an absent or unusable row falls through to the next location, which
    // is what keeps a removed project from coming back through `storage.json`.
    if (entries) {
      return { entries, storageKey };
    }
  }

  return undefined;
}

async function loadSqlite(): Promise<SqliteConstructor | undefined> {
  try {
    const module = (await import("node:sqlite")) as unknown as { DatabaseSync: SqliteConstructor };
    return module.DatabaseSync;
  } catch {
    // Runtimes without `node:sqlite` fall back to the CLI in the callers.
    return undefined;
  }
}

/**
 * The `sqlite3` CLI only ships with macOS, where the shared `executeSQL` helper
 * uses it as a second reader. Windows reads through `node:sqlite`, which Raycast
 * ships; when that is unavailable there is nothing to fall back to, so the
 * failure is reported instead of looking like an empty history.
 */
const CAN_FALL_BACK_TO_SQLITE_CLI = process.platform !== "win32";

async function queryDatabase(databasePath: string, query: string): Promise<DatabaseRow[]> {
  const DatabaseSync = await loadSqlite();
  let moduleError: unknown;

  if (DatabaseSync) {
    try {
      const database = new DatabaseSync(databasePath, { readOnly: true });
      try {
        return database.prepare(query).all() as DatabaseRow[];
      } finally {
        database.close();
      }
    } catch (error) {
      // The database is locked or unreadable: the CLI below gets another try.
      moduleError = error;
    }
  }

  if (!CAN_FALL_BACK_TO_SQLITE_CLI) {
    throw new Error(
      `Cannot read the editor's state database: ${errorMessage(moduleError ?? "node:sqlite is unavailable")}`,
    );
  }

  try {
    return await executeSQL<DatabaseRow>(databasePath, query);
  } catch (error) {
    throw new Error(
      `Cannot read the editor's state database: ${errorMessage(error)}${
        moduleError ? ` (node:sqlite: ${errorMessage(moduleError)})` : ""
      }`,
    );
  }
}

/**
 * Rewrites the stored list, keeping every other field of the value intact: the
 * row belongs to the editor, so only `entries` is replaced.
 *
 * `mutate` receives the entries as they are stored right now and returns the
 * list to save, or `undefined` when there is nothing to write. The database is
 * locked for the read *and* the write, so a list the editor appended to in
 * between is not silently overwritten with an older copy.
 *
 * `node:sqlite` is required here: the `sqlite3` CLI cannot hold a transaction
 * open across a read, which is exactly the guarantee this function exists for.
 */
async function writeStoredEntries(
  databasePath: string,
  storageKey: RecentStorageKey,
  mutate: (entries: StoredEntry[]) => StoredEntry[] | undefined,
): Promise<boolean> {
  const DatabaseSync = await loadSqlite();

  if (!DatabaseSync) {
    throw new Error(
      "Writing the editor's state database requires node:sqlite, which this Raycast build does not provide.",
    );
  }

  const database = new DatabaseSync(databasePath);
  try {
    // Wait for the editor instead of failing straight away when it holds a lock.
    database.exec("PRAGMA busy_timeout = 3000");
    database.exec("BEGIN IMMEDIATE");

    // Synchronous from here to COMMIT, so nothing the editor writes can land
    // between the read and the update.
    const payload = storedPayloadOf(rawStoredValue(database, storageKey));
    const next = mutate(storedEntriesOf(payload));
    if (!next) {
      database.exec("ROLLBACK");
      return false;
    }

    database
      .prepare("INSERT OR REPLACE INTO ItemTable (key, value) VALUES (?, ?)")
      .run(storageKey, JSON.stringify({ ...payload, entries: next }));
    database.exec("COMMIT");
    return true;
  } catch (error) {
    // BEGIN can fail on its own, in which case there is nothing to roll back and
    // a failing ROLLBACK would hide the real reason.
    try {
      database.exec("ROLLBACK");
    } catch {
      // No transaction was open.
    }

    throw error;
  } finally {
    database.close();
  }
}

/** Raw `value` column of a row, read on an open writing connection. */
function rawStoredValue(database: SqliteDatabase, storageKey: RecentStorageKey): string | undefined {
  const rows = database.prepare("SELECT value FROM ItemTable WHERE key = ?").all(storageKey);
  const value = (rows[0] as { value?: unknown } | undefined)?.value;
  return typeof value === "string" ? value : undefined;
}

function storedPayloadOf(raw: string | undefined): Record<string, unknown> {
  if (!raw) {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function storedEntriesOf(payload: Record<string, unknown>): StoredEntry[] {
  return Array.isArray(payload.entries) ? (payload.entries.filter(isStoredEntry) as StoredEntry[]) : [];
}

/** Parsed `entries` array, or `undefined` when the value holds no usable list. */
function parseEntryArray(value: string): StoredEntry[] | undefined {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!isRecord(parsed) || !Array.isArray(parsed.entries)) {
      return undefined;
    }

    return parsed.entries.filter(isStoredEntry) as StoredEntry[];
  } catch {
    return undefined;
  }
}

async function readFromStorageJson(storageJsonPath: string): Promise<StoredEntry[]> {
  if (!existsSync(storageJsonPath)) {
    return [];
  }

  let state: StoredState;
  try {
    state = JSON.parse(await readFile(storageJsonPath, "utf8")) as StoredState;
  } catch {
    return [];
  }

  const entries: StoredEntry[] = [];

  // Currently open windows are the most recent ones.
  const backup = state.backupWorkspaces;
  for (const entry of [...(backup?.workspaces ?? []), ...(backup?.folders ?? [])].reverse()) {
    if (isStoredEntry(entry)) {
      entries.push(entry);
    }
  }

  // The association map is appended in opening order, so the last key is the
  // most recently opened workspace.
  const associations = state.profileAssociations?.workspaces ?? {};
  for (const uri of Object.keys(associations).reverse()) {
    entries.push(uri.endsWith(".code-workspace") ? { workspace: { configPath: uri } } : { folderUri: uri });
  }

  return entries;
}

function toRecentEntries(entries: StoredEntry[]): RecentEntry[] {
  const seen = new Set<string>();
  const recent: RecentEntry[] = [];

  for (const entry of entries) {
    if (recent.length >= MAX_ENTRIES) {
      break;
    }

    const resolved = resolveEntry(entry);
    if (!resolved) {
      continue;
    }

    // Remote paths alone are ambiguous across hosts, so the URI identifies them.
    const key = resolved.remote?.uri ?? resolved.path;
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    recent.push({ ...resolved, rank: recent.length });
  }

  return recent;
}

type ResolvedEntry = Pick<RecentEntry, "path" | "kind" | "remote" | "storedUri">;

function resolveEntry(entry: StoredEntry): ResolvedEntry | undefined {
  const workspacePath = entry.workspace?.configPath;
  const uri = workspacePath ?? entry.folderUri ?? entry.fileUri;
  if (!uri) {
    return undefined;
  }

  // A lone `fileUri` is a file opened directly in the editor; folders and
  // workspace files come with their own key.
  const kind: ProjectKind = uri.endsWith(".code-workspace")
    ? "workspace"
    : entry.fileUri && !entry.folderUri && !workspacePath
      ? "file"
      : "folder";

  if (uri.startsWith("vscode-remote://")) {
    const remote = toRemoteTarget(uri);
    return remote ? { path: remote.path, kind, remote, storedUri: uri } : undefined;
  }

  const localPath = toLocalPath(uri);
  return localPath ? { path: localPath, kind, storedUri: uri } : undefined;
}

/** URI of a stored entry, as it appears in the database. */
function storedEntryUri(entry: StoredEntry): string | undefined {
  return entry.workspace?.configPath ?? entry.folderUri ?? entry.fileUri;
}

/**
 * Converts a `file://` URI into an absolute path. Other schemes are handled by
 * `toRemoteTarget`.
 */
function toLocalPath(uri: string): string | undefined {
  if (!uri.startsWith("file://")) {
    return undefined;
  }

  try {
    return fileURLToPath(uri);
  } catch {
    return undefined;
  }
}

/** `vscode-remote://ssh-remote%2Bhost/home/me/app` → authority + remote path. */
function toRemoteTarget(uri: string): RemoteTarget | undefined {
  try {
    const parsed = new URL(uri);
    const authority = decodeURIComponent(parsed.host);
    if (!authority) {
      return undefined;
    }

    const remotePath = decodeURIComponent(parsed.pathname);

    // A remote window opened by URI may carry window state in the query string.
    return { authority, uri: uri.split("?")[0], path: remotePath || "/" };
  } catch {
    return undefined;
  }
}

function isStoredEntry(value: unknown): value is StoredEntry {
  return isRecord(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
