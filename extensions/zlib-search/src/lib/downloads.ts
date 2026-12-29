/**
 * Tracks downloads on disk so any command can show what is running and what
 * has finished. Each download has a record (<key>.json), the CLI's progress
 * output (<key>.log), its result (<key>.out) and, once canceled, a marker
 * (<key>.cancel). One file per download means concurrent commands never
 * overwrite each other's state.
 */
import { execFileSync, spawn } from "child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "fs";
import { homedir, uptime } from "os";
import { basename, dirname, extname, join } from "path";

export type DownloadStatus =
  "waiting" | "downloading" | "completed" | "failed" | "cancelled";

export interface DownloadRecord {
  key: string;
  bookId: string;
  name: string;
  authors?: string[];
  extension?: string;
  size?: string;
  status: DownloadStatus;
  createdAt: number;
  batchId?: string;
  pid?: number;
  zlibPath?: string;
  downloadDir?: string;
  // Windows only: this download's own temporary folder.
  stagingDir?: string;
  startedAt?: number;
  finishedAt?: number;
  path?: string;
  error?: string;
}

export interface Download extends DownloadRecord {
  percent?: number;
  transferred?: string;
}

interface TrackedBook {
  id: string;
  name: string;
  authors?: string[];
  extension?: string;
  size?: string;
}

const MAX_FINISHED = 50;
let lastCreatedAt = 0;
// A bulk download starts the next book right after the previous one ends, so a
// longer silence means the command running the batch is gone.
const ORPHAN_AFTER_MS = 30_000;
// How long to trust a process id before checking again that it is still ours.
const RECHECK_AFTER_MS = 30_000;
const verified = new Map<string, { at: number; state: ProcessState }>();
// How far a process's start may be from when it was recorded.
const START_TOLERANCE_MS = 5000;

/**
 * "ours" is the CLI for this download, "other" a process that has taken over
 * its id, and "unknown" means the system could not be asked.
 */
export type ProcessState = "ours" | "other" | "gone" | "unknown";

// Replaceable so the "could not be asked" case can be tested.
export const system = { run: execFileSync };

const recordPath = (dir: string, key: string) => join(dir, `${key}.json`);
const logPath = (dir: string, key: string) => join(dir, `${key}.log`);
const outPath = (dir: string, key: string) => join(dir, `${key}.out`);
const donePath = (dir: string, bookId: string) =>
  join(dir, `${encodeURIComponent(bookId)}.done`);
const cancelPath = (dir: string, key: string) => join(dir, `${key}.cancel`);

function expandHome(path: string): string {
  return path.startsWith("~") ? path.replace("~", homedir()) : path;
}

function readText(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}

function modifiedAt(path: string): number | undefined {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return undefined;
  }
}

function writeRecord(dir: string, record: DownloadRecord) {
  mkdirSync(dir, { recursive: true });
  // Unique per write: two commands writing one record must not share a file.
  const random = Math.random().toString(36).slice(2, 8);
  const tmp = `${recordPath(dir, record.key)}.${process.pid}-${random}.tmp`;
  writeFileSync(tmp, JSON.stringify(record));
  renameSync(tmp, recordPath(dir, record.key));
}

function readRecord(dir: string, key: string): DownloadRecord | undefined {
  try {
    return JSON.parse(readText(recordPath(dir, key))) as DownloadRecord;
  } catch {
    return undefined;
  }
}

function processExists(record: DownloadRecord): boolean {
  if (!record.pid || !record.startedAt) return false;
  // A process id from before the last restart may now belong to another app.
  if (record.startedAt < Date.now() - uptime() * 1000 - 5000) return false;
  try {
    process.kill(record.pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** A process's start time and command line, or undefined if unavailable. */
function processInfo(pid: number) {
  const windows = process.platform === "win32";
  const [file, args] = windows
    ? [
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `$p = Get-CimInstance Win32_Process -Filter 'ProcessId=${Number(pid)}'; if ($p) { '{0} {1}' -f ([DateTimeOffset]$p.CreationDate).ToUnixTimeMilliseconds(), $p.CommandLine }`,
        ],
      ]
    : ["/bin/ps", ["-ww", "-o", "etime=,command=", "-p", String(pid)]];
  try {
    const output = String(
      system.run(file, args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 5000,
        windowsHide: true,
      }),
    ).trim();
    const match = output.match(/^(\S+)\s+([\s\S]+)$/);
    if (!match) return undefined;
    const [, time, command] = match;
    // Windows reports when it started, ps how long ago ([[dd-]hh:]mm:ss).
    let startedAt = Number(time);
    if (!windows) {
      const [seconds = 0, minutes = 0, hours = 0, days = 0] = time
        .split(/[-:]/)
        .map(Number)
        .reverse();
      const elapsed = ((days * 24 + hours) * 60 + minutes) * 60 + seconds;
      startedAt = Date.now() - elapsed * 1000;
    }
    return { startedAt, command };
  } catch {
    return undefined;
  }
}

/**
 * Whether the stored process id still belongs to this download: same program,
 * same book and same start time. The system can hand a finished process's id
 * to an unrelated one, even to another download of the same book.
 */
export function inspectProcess(record: DownloadRecord): ProcessState {
  if (!processExists(record)) return "gone";
  const info = processInfo(record.pid!);
  if (!info) return "unknown";
  const command = info.command.replace(/"/g, "");
  const same =
    command.includes(`${record.zlibPath ?? ""} download ${record.bookId} `) &&
    Math.abs(info.startedAt - record.startedAt!) < START_TOLERANCE_MS;
  return same ? "ours" : "other";
}

/**
 * For display. Recent progress output is proof enough; once it goes quiet,
 * check the process (at most every 30 seconds, as the check is not free). Only
 * a confirmed mismatch or a missing process counts as stopped.
 */
function isRunning(dir: string, record: DownloadRecord): boolean {
  if (!processExists(record)) return false;
  const lastOutput = modifiedAt(logPath(dir, record.key)) ?? 0;
  if (Date.now() - lastOutput < RECHECK_AFTER_MS) return true;
  let cached = verified.get(record.key);
  if (!cached || Date.now() - cached.at >= RECHECK_AFTER_MS) {
    cached = { at: Date.now(), state: inspectProcess(record) };
    verified.set(record.key, cached);
  }
  return cached.state === "ours" || cached.state === "unknown";
}

/**
 * Removes a Windows download's temporary folder. Only the CLI's partial files
 * are deleted: a finished book that could not be moved out stays.
 */
function removeStaging(record: DownloadRecord) {
  const folder = record.stagingDir;
  if (!folder) return;
  try {
    for (const name of readdirSync(folder)) {
      if (/^\.zlib-.*\.part$/.test(name)) {
        rmSync(join(folder, name), { force: true });
      }
    }
    rmdirSync(folder);
  } catch {
    // Already gone, still in use, or holding a book.
  }
}

/** A path for `name` in `folder` that no existing file is using. */
function freePath(folder: string, name: string): string {
  const extension = extname(name);
  const stem = name.slice(0, name.length - extension.length);
  let path = join(folder, name);
  for (let n = 2; existsSync(path); n++) {
    path = join(folder, `${stem} (${n})${extension}`);
  }
  return path;
}

/** True while `path` is still inside this download's temporary folder. */
function isStaged(record: DownloadRecord, path: string): boolean {
  return (
    !!record.stagingDir &&
    basename(dirname(path)) === basename(record.stagingDir)
  );
}

/**
 * Moves a finished book from its temporary folder into the download folder,
 * never over an existing file, and returns where it now is. If it can't be
 * moved yet, it stays where it was.
 */
function moveIntoPlace(
  dir: string,
  record: DownloadRecord,
  saved: string,
): string {
  if (!record.downloadDir || !isStaged(record, saved)) return saved;
  if (!existsSync(saved)) {
    // Another command moved it first, and recorded where to.
    return parseResult(readText(outPath(dir, record.key)))?.path ?? saved;
  }
  const target = freePath(record.downloadDir, basename(saved));
  try {
    renameSync(saved, target);
  } catch {
    return saved;
  }
  // The result now points at the final place, for every later reader.
  writeFileSync(outPath(dir, record.key), JSON.stringify({ path: target }));
  removeStaging(record);
  return target;
}

export function parseProgress(log: string) {
  const matches = [...log.matchAll(/(\d+)% \(([^)]+)\)/g)];
  const last = matches[matches.length - 1];
  return last
    ? { percent: Number(last[1]), transferred: last[2] }
    : { percent: undefined, transferred: undefined };
}

export function parseError(log: string): string | undefined {
  // eslint-disable-next-line no-control-regex
  const plain = log.replace(/\x1b\[[0-9;]*m/g, "");
  const match = plain.match(/Error:\s*([\s\S]+)/);
  return match?.[1].trim().replace(/\s+/g, " ");
}

function parseResult(out: string): { path: string } | undefined {
  try {
    const result = JSON.parse(out) as { path?: string };
    return result.path ? { path: result.path } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Works out the current state of a download from its files. The only thing it
 * changes on disk is finishing the Windows temporary folder.
 */
function resolve(dir: string, record: DownloadRecord): Download {
  const { status } = record;
  if (status === "completed" || status === "failed") return record;

  // Check the process before reading its output: the other order could miss a
  // result written between the two and report a finished download as failed.
  const alive = status === "downloading" && isRunning(dir, record);
  const result = parseResult(readText(outPath(dir, record.key)));

  // A saved file wins over a cancel that arrived too late.
  if (result) {
    return {
      ...record,
      status: "completed",
      path: moveIntoPlace(dir, record, result.path),
      finishedAt: modifiedAt(outPath(dir, record.key)),
    };
  }
  const cancelledAt = modifiedAt(cancelPath(dir, record.key));
  if (cancelledAt !== undefined) {
    if (!alive) removeStaging(record);
    return { ...record, status: "cancelled", finishedAt: cancelledAt };
  }
  if (status !== "downloading") return record;

  const log = readText(logPath(dir, record.key));
  if (alive) return { ...record, ...parseProgress(log) };
  removeStaging(record);
  return {
    ...record,
    status: "failed",
    error: parseError(log) ?? "The download was interrupted.",
    finishedAt: modifiedAt(logPath(dir, record.key)),
  };
}

/** All tracked downloads, newest first. */
export function listDownloads(dir: string): Download[] {
  let files: string[];
  try {
    files = readdirSync(dir);
  } catch {
    return [];
  }

  const downloads = files
    .filter((file) => file.endsWith(".json"))
    .map((file) => readRecord(dir, file.slice(0, -".json".length)))
    .filter((record): record is DownloadRecord => !!record)
    .map((record) => resolve(dir, record));

  return downloads
    .map((download) => {
      if (download.status !== "waiting") return download;
      const batch = downloads.filter((d) => d.batchId === download.batchId);
      if (batch.some((d) => d.status === "downloading")) return download;
      const lastActivity = Math.max(
        ...batch.map((d) => d.finishedAt ?? d.createdAt),
      );
      if (Date.now() - lastActivity < ORPHAN_AFTER_MS) return download;
      return {
        ...download,
        status: "failed" as const,
        error: "Not started: the bulk download was closed first.",
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function removeDownload(dir: string, key: string) {
  // Keep the fact that the book was saved, for the Download Queue.
  const record = readRecord(dir, key);
  const download = record && resolve(dir, record);
  if (download?.status === "completed") {
    writeFileSync(
      donePath(dir, download.bookId),
      String(download.finishedAt ?? Date.now()),
    );
  }
  if (record) removeStaging(record);
  for (const path of [recordPath, logPath, outPath, cancelPath]) {
    rmSync(path(dir, key), { force: true });
  }
}

export function clearFinished(dir: string, keep = 0) {
  listDownloads(dir)
    .filter((d) => d.status !== "downloading" && d.status !== "waiting")
    .slice(keep)
    .forEach((d) => removeDownload(dir, d.key));
}

/** When each book was last saved, including ones since cleared from the list. */
export function completedBooks(dir: string): Map<string, number> {
  const books = new Map<string, number>();
  const note = (id: string, at: number) =>
    books.set(id, Math.max(at, books.get(id) ?? 0));
  try {
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".done")) continue;
      const id = decodeURIComponent(file.slice(0, -".done".length));
      note(id, Number(readText(join(dir, file))) || 0);
    }
  } catch {
    // Nothing has been downloaded yet.
  }
  for (const d of listDownloads(dir)) {
    if (d.status === "completed") note(d.bookId, d.finishedAt ?? 0);
  }
  return books;
}

export function createDownload(
  dir: string,
  book: TrackedBook,
  batchId?: string,
): DownloadRecord {
  clearFinished(dir, MAX_FINISHED);
  // Strictly increasing, so a batch keeps its order.
  lastCreatedAt = Math.max(Date.now(), lastCreatedAt + 1);
  const createdAt = lastCreatedAt;
  const random = Math.random().toString(36).slice(2, 8);
  const record: DownloadRecord = {
    key: `${createdAt}-${random}`,
    bookId: book.id,
    name: book.name,
    authors: book.authors,
    extension: book.extension,
    size: book.size,
    status: "waiting",
    createdAt,
    batchId,
  };
  writeRecord(dir, record);
  return record;
}

/**
 * Starts the CLI for a waiting record and resolves with the saved file's path.
 * The process writes straight to files, so it does not depend on the command
 * that started it staying open.
 */
export function runDownload(
  dir: string,
  record: DownloadRecord,
  zlibPath: string,
  downloadDir: string,
  env: NodeJS.ProcessEnv,
): Promise<string> {
  return new Promise((done, fail) => {
    // It may have been cancelled from another command while waiting.
    if (!isStillWaiting(dir, record.key)) {
      fail(new Error("Canceled"));
      return;
    }
    // Windows kills a canceled CLI before it can delete its partial file, so
    // give each download a folder of its own that can be cleared safely.
    const windows = process.platform === "win32";
    const targetDir = windows ? expandHome(downloadDir) : downloadDir;
    const stagingDir = windows
      ? join(targetDir, `.zlib-download-${record.key}`)
      : undefined;
    if (stagingDir) mkdirSync(stagingDir, { recursive: true });

    const out = openSync(outPath(dir, record.key), "w");
    const log = openSync(logPath(dir, record.key), "w");
    const child = spawn(
      zlibPath,
      ["download", record.bookId, "--dir", stagingDir ?? targetDir, "--json"],
      {
        env,
        stdio: ["ignore", out, log],
        detached: !windows,
        windowsHide: true,
      },
    );
    closeSync(out);
    closeSync(log);

    const started: DownloadRecord = {
      ...record,
      status: "downloading",
      pid: child.pid,
      zlibPath,
      downloadDir: targetDir,
      stagingDir,
      startedAt: Date.now(),
    };
    writeRecord(dir, started);
    // A cancel may have arrived while the CLI was starting. It writes its
    // marker before reading the record, so one of the two always sees the
    // other. This handle can only be the process just started.
    if (existsSync(cancelPath(dir, record.key))) child.kill("SIGINT");

    let settled = false;
    const settle = (spawnError?: Error) => {
      if (settled) return;
      settled = true;
      const tracked = !!readRecord(dir, record.key);
      const result = parseResult(readText(outPath(dir, record.key)));
      const finishedAt = Date.now();

      // Checked first: a finished file counts even if a cancel raced it.
      if (result) {
        const path = moveIntoPlace(dir, started, result.path);
        // Left as downloading if the move failed, so it is tried again.
        if (tracked && !isStaged(started, path)) {
          writeRecord(dir, {
            ...started,
            status: "completed",
            path,
            finishedAt,
          });
        }
        done(path);
        return;
      }
      removeStaging(started);
      if (existsSync(cancelPath(dir, record.key))) {
        fail(new Error("Canceled"));
        return;
      }
      const error =
        spawnError?.message ??
        parseError(readText(logPath(dir, record.key))) ??
        "The download was interrupted.";
      if (tracked) {
        writeRecord(dir, {
          ...started,
          status: "failed",
          error,
          finishedAt,
        });
      }
      fail(new Error(error));
    };

    child.on("error", settle);
    child.on("close", () => settle());
  });
}

/**
 * Cancels a waiting or running download. Returns false, changing nothing, if
 * the running process could not be identified and so was not stopped.
 */
export function cancelDownload(dir: string, key: string): boolean {
  const finished = (record?: DownloadRecord) =>
    !record ||
    (record.status !== "downloading" && record.status !== "waiting") ||
    !!parseResult(readText(outPath(dir, key)));
  if (finished(readRecord(dir, key))) return true;

  // The marker comes first, and nothing else overwrites it (see runDownload).
  writeFileSync(cancelPath(dir, key), "");
  const record = readRecord(dir, key);
  if (finished(record) || record!.status !== "downloading") return true;

  // Never signal a process id without confirming, right before, that it is
  // still this download.
  const state = inspectProcess(record!);
  if (state === "unknown") {
    rmSync(cancelPath(dir, key), { force: true });
    return false;
  }
  if (state === "ours") {
    try {
      // SIGINT lets the CLI delete its partial file before exiting. Windows
      // ends the process outright; its temporary folder is cleared after.
      process.kill(record!.pid!, "SIGINT");
    } catch {
      // It finished in the meantime.
    }
    if (process.platform === "win32") {
      setTimeout(() => removeStaging(record!), 1000);
    }
  }
  return true;
}

/** True if a waiting record has not been canceled or removed. */
export function isStillWaiting(dir: string, key: string): boolean {
  return (
    readRecord(dir, key)?.status === "waiting" &&
    !existsSync(cancelPath(dir, key))
  );
}

export function isActive(dir: string, bookId: string): boolean {
  return listDownloads(dir).some(
    (d) =>
      d.bookId === bookId &&
      (d.status === "downloading" || d.status === "waiting"),
  );
}
