import { randomBytes } from "node:crypto";
import {
  access,
  constants,
  open,
  chmod,
  copyFile,
  lstat,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { scopeSelects, type AppScope } from "./identifiers.ts";

/** Delivered-notification archives kept by the UserNotifications framework. */
export const REMOTE_STORE_RELATIVE_PATH =
  "Library/Group Containers/group.com.apple.UserNotifications/Library/UserNotifications/Remote/default";

/** The only file name eligible for replacement inside an app’s delivery directory. */
export const DELIVERED_PLIST_NAME = "DeliveredNotifications.plist";

/**
 * A keyed archive whose root object is nil, as a binary property list:
 * `{$archiver: NSKeyedArchiver, $objects: [$null], $top: {root: UID(0)}, $version: 100000}`.
 */
export const EMPTY_ARCHIVE = Buffer.from(
  "YnBsaXN0MDDUAQIDBAUGCAtZJGFyY2hpdmVyWCRvYmplY3RzVCR0b3BYJHZlcnNpb25fEA9OU0tleWVkQXJjaGl2ZXKhB1UkbnVsbNEJClRyb290gAASAAGGoAgRGyQpMkRGTE9UVgAAAAAAAAEBAAAAAAAAAAwAAAAAAAAAAAAAAAAAAABb",
  "base64",
);

/** An archive this small holds no notifications. */
export const EMPTY_ARCHIVE_MAX_BYTES = EMPTY_ARCHIVE.length;

/** Maximum number of opt-in backup runs in Bellhop’s own support directory. */
export const BACKUP_RUNS_TO_KEEP = 5;
const BACKUP_RUN_NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-\d+$/;

/** Archives sit one folder below the root; the limit only bounds a runaway walk. */
const MAX_DEPTH = 16;

/**
 * An inaccessible folder or failed archive operation. Retain denial separately for the
 * privacy-settings action.
 */
export type RemoteProblem = { file: string; reason: string; denied: boolean };

/**
 * Root-level store failure. Problems in an individual source directory travel with a
 * successful scan.
 */
export type RemoteFailure =
  | { status: "absent" }
  | { status: "denied"; path: string }
  | { status: "failed"; path: string; reason: string };

/**
 * Account for replacements, preserved archives and failures independently of database
 * record counts.
 */
export type RemoteOutcome =
  | {
      status: "ok";
      path: string;
      /** Identifiers (folder names) whose delivered archive was emptied. */
      cleared: string[];
      /** Non-empty archives left alone because of the app scope. */
      kept: number;
      /** Archives that could not be emptied and folders that could not be read. */
      failures: RemoteProblem[];
      /** Archives emptied without a backup copy because the copy failed. */
      backupFailures: number;
    }
  | RemoteFailure;

/** Read-only sender identifiers and any folders that could not be inspected. */
export type RemoteListing =
  | { status: "ok"; path: string; sources: string[]; failures: RemoteProblem[] }
  | RemoteFailure;

/**
 * The notification home, optional private backup root and injectable clock for retention
 * tests.
 */
export type RemoteOptions = {
  home: string;
  /** Where to copy archives before emptying them. Omit to skip backups. */
  backupDir?: string;
  now?: () => Date;
};

/**
 * Preflight metadata used to detect replacement or a new delivery before the final
 * rename.
 */
type DeliveredArchive = {
  file: string;
  source: string;
  size: number;
  mode: number;
  mtime: number;
  ino: number;
};
/** Files discovered during traversal and all non-benign read failures. */
type Scan = {
  archives: DeliveredArchive[];
  /** Folders below the root that could not be read. */
  unreadable: RemoteProblem[];
};

/**
 * A plan with no write side effects. The untouched outcome is returned when another
 * store blocks the clear.
 */
interface PreparedArchives {
  status: "ready";
  untouched: Extract<RemoteOutcome, { status: "ok" }>;
  sources: string[];
  selected: DeliveredArchive[];
}

/**
 * Check selected headers and directory permissions without decoding messages. In age
 * mode every archive is preserved.
 */
export async function prepareArchives(
  options: RemoteOptions,
  scope: AppScope,
  preserveAll = false,
): Promise<PreparedArchives | RemoteFailure> {
  const root = path.join(options.home, REMOTE_STORE_RELATIVE_PATH);
  const scanned = await scanStore(root);
  if (scanned.status !== "ok") return scanned;

  const pending = scanned.scan.archives.filter(
    (archive) => archive.size > EMPTY_ARCHIVE_MAX_BYTES,
  );
  const selected = pending.filter(
    (archive) => !preserveAll && scopeSelects(scope, archive.source),
  );
  const failures = [...scanned.scan.unreadable];
  await Promise.all(
    selected.map(async (archive) => {
      try {
        await access(path.dirname(archive.file), constants.W_OK);
        const file = await open(
          archive.file,
          constants.O_RDONLY | constants.O_NOFOLLOW,
        );
        try {
          const header = Buffer.alloc(8);
          await file.read(header, 0, header.length, 0);
          if (!header.equals(EMPTY_ARCHIVE.subarray(0, 8)))
            throw new Error(
              "Unknown delivered archive format. Nothing was cleared.",
            );
        } finally {
          await file.close();
        }
      } catch (error) {
        failures.push(problem(archive.file, error));
      }
    }),
  );
  const untouched: Extract<RemoteOutcome, { status: "ok" }> = {
    status: "ok",
    path: root,
    cleared: [],
    kept: pending.length,
    failures,
    backupFailures: 0,
  };
  return {
    status: "ready" as const,
    untouched,
    sources: pending.map((a) => a.source),
    selected,
  };
}

/**
 * Apply a validated plan only after database success or confirmed absence. Independent
 * filesystem failures remain reportable.
 */
export async function applyArchives(
  prepared: PreparedArchives,
  options: RemoteOptions,
): Promise<RemoteOutcome> {
  const { untouched, selected } = prepared;
  if (untouched.failures.length) return untouched;
  const root = untouched.path;
  const failures: RemoteProblem[] = [];
  const backupRunDir = options.backupDir
    ? path.join(options.backupDir, backupRunName(options.now))
    : undefined;

  const cleared: string[] = [];
  let backupFailures = 0;
  await Promise.all(
    selected.map(async (archive) => {
      if (backupRunDir) {
        // A backup is a safety net, not a precondition: the clear the user
        // asked for goes ahead without it.
        await backUp(archive.file, root, backupRunDir).catch(() => {
          backupFailures += 1;
        });
      }
      try {
        if (await replaceWithEmptyArchive(archive))
          cleared.push(archive.source);
      } catch (error) {
        failures.push(problem(archive.file, error));
      }
    }),
  );

  if (backupRunDir && options.backupDir && selected.length > 0)
    await pruneBackups(options.backupDir);

  return {
    status: "ok",
    path: root,
    cleared: cleared.sort((left, right) => left.localeCompare(right)),
    kept: untouched.kept - selected.length,
    failures,
    backupFailures,
  };
}

/**
 * Return metadata for pending archives without opening payloads or creating backup
 * directories.
 */
export async function listRemoteSources(
  options: Pick<RemoteOptions, "home">,
): Promise<RemoteListing> {
  const root = path.join(options.home, REMOTE_STORE_RELATIVE_PATH);
  const scanned = await scanStore(root);
  if (scanned.status !== "ok") return scanned;

  const sources = scanned.scan.archives
    .filter((archive) => archive.size > EMPTY_ARCHIVE_MAX_BYTES)
    .map((archive) => archive.source);
  return {
    status: "ok",
    path: root,
    sources: [...new Set(sources)].sort((left, right) =>
      left.localeCompare(right),
    ),
    failures: scanned.scan.unreadable,
  };
}

/**
 * Bound the traversal to one known root and classify root failures separately from
 * per-app errors.
 */
async function scanStore(
  root: string,
): Promise<{ status: "ok"; scan: Scan } | RemoteFailure> {
  const scan: Scan = { archives: [], unreadable: [] };
  try {
    await walk(root, 0, scan);
  } catch (error) {
    const code = errorCode(error);
    if (code === "ENOENT" || code === "ENOTDIR") return { status: "absent" };
    if (isPermissionError(error)) return { status: "denied", path: root };
    return { status: "failed", path: root, reason: errorMessage(error) };
  }
  return { status: "ok", scan };
}

/**
 * Only a failure to read the root itself is fatal. A folder below it that
 * cannot be read is recorded, so it is reported rather than taken for empty.
 */
async function walk(
  directory: string,
  depth: number,
  scan: Scan,
): Promise<void> {
  const entries = await readdir(directory, { withFileTypes: true });
  await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        // Hidden directories can contain backups from unrelated utilities.
        // Nothing in a notification store is ours to prune.
        if (entry.name.startsWith(".")) return;
        if (depth < MAX_DEPTH) {
          await walk(entryPath, depth + 1, scan).catch((error) => {
            // Removed since it was listed: nothing left to clear.
            if (errorCode(error) === "ENOENT") return;
            scan.unreadable.push(problem(entryPath, error));
          });
        }
        return;
      }
      if (entry.name !== DELIVERED_PLIST_NAME || !entry.isFile()) return;
      try {
        const stats = await lstat(entryPath);
        if (!stats.isFile()) return;
        scan.archives.push({
          file: entryPath,
          // The folder holding the archive names the app it belongs to.
          source: path.basename(directory),
          size: stats.size,
          mode: stats.mode & 0o777,
          mtime: stats.mtimeMs,
          ino: stats.ino,
        });
      } catch (error) {
        if (errorCode(error) !== "ENOENT")
          scan.unreadable.push(problem(entryPath, error));
      }
    }),
  );
}

/**
 * Swaps the archive in with a rename so a reader never sees a partial file.
 * Leave a changed file for the next run if a delivery arrived during the clear.
 */
async function replaceWithEmptyArchive(
  archive: DeliveredArchive,
): Promise<boolean> {
  // The random suffix keeps concurrent clears from sharing a temporary file.
  const temporary = path.join(
    path.dirname(archive.file),
    `.${DELIVERED_PLIST_NAME}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`,
  );
  await writeFile(temporary, EMPTY_ARCHIVE, {
    flag: "wx",
    mode: archive.mode,
  });
  try {
    await chmod(temporary, archive.mode);
    const current = await lstat(archive.file);
    if (
      !current.isFile() ||
      current.ino !== archive.ino ||
      current.size !== archive.size ||
      current.mtimeMs !== archive.mtime
    ) {
      // Another writer may already have performed this exact clear.
      if (
        current.isFile() &&
        current.size === EMPTY_ARCHIVE.length &&
        (await readFile(archive.file)).equals(EMPTY_ARCHIVE)
      ) {
        await rm(temporary, { force: true });
        return false;
      }
      throw new Error(
        "A delivered archive changed during the clear. Try again.",
      );
    }
    await rename(temporary, archive.file);
    return true;
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

/**
 * Create an owner-only copy in the current run directory. Exclusive creation avoids
 * overwriting an earlier copy.
 */
async function backUp(
  file: string,
  root: string,
  backupRunDir: string,
): Promise<void> {
  await mkdir(backupRunDir, { recursive: true, mode: 0o700 });
  const name = path.relative(root, file).split(path.sep).join("__");
  const target = path.join(backupRunDir, name);
  await copyFile(file, target, constants.COPYFILE_EXCL);
  await chmod(target, 0o600);
}

/**
 * Use a sortable UTC timestamp and process ID for deterministic retention across
 * launches.
 */
function backupRunName(now: (() => Date) | undefined): string {
  const stamp = (now?.() ?? new Date()).toISOString().replace(/[:.]/g, "-");
  return `${stamp}-${process.pid}`;
}

/** Keeps the newest runs; never touches anything this module did not name. */
async function pruneBackups(backupDir: string): Promise<void> {
  try {
    const entries = await readdir(backupDir, { withFileTypes: true });
    const runs = entries
      .filter(
        (entry) => entry.isDirectory() && BACKUP_RUN_NAME.test(entry.name),
      )
      .map((entry) => entry.name)
      .sort()
      .reverse();
    await Promise.all(
      runs.slice(BACKUP_RUNS_TO_KEEP).map((name) =>
        rm(path.join(backupDir, name), {
          recursive: true,
          force: true,
        }).catch(() => undefined),
      ),
    );
  } catch {
    // No backup folder yet, or it is unreadable: nothing to prune.
  }
}

/** Attach filesystem context without reading file contents into the diagnostic. */
function problem(file: string, error: unknown): RemoteProblem {
  return {
    file,
    reason: errorMessage(error),
    denied: isPermissionError(error),
  };
}

/** Treat both POSIX denial and macOS privacy denial as access problems. */
function isPermissionError(error: unknown): boolean {
  const code = errorCode(error);
  return code === "EPERM" || code === "EACCES";
}

/** Read an errno only from values that carry one. */
function errorCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error
    ? String(error.code)
    : undefined;
}

/** Normalize caught filesystem errors before adding them to a per-file report. */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
