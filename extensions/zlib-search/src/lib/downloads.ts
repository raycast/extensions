/**
 * Tracks downloads on disk so any command can show what is running and what
 * has finished. Each download has a record (<key>.json), the CLI's progress
 * output (<key>.log) and its result (<key>.out). One file per download means
 * concurrent commands never overwrite each other's state.
 */
import { execFileSync, spawn } from "child_process";
import {
  closeSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "fs";
import { homedir, uptime } from "os";
import { join } from "path";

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
  downloadDir?: string;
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
const verified = new Map<string, { at: number; ours: boolean }>();

const recordPath = (dir: string, key: string) => join(dir, `${key}.json`);
const logPath = (dir: string, key: string) => join(dir, `${key}.log`);
const outPath = (dir: string, key: string) => join(dir, `${key}.out`);
const donePath = (dir: string, bookId: string) =>
  join(dir, `${encodeURIComponent(bookId)}.done`);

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

/** The command line of a running process, or "" if it can't be read. */
function commandLine(pid: number): string {
  const [file, args] =
    process.platform === "win32"
      ? [
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            `(Get-CimInstance Win32_Process -Filter 'ProcessId=${Number(pid)}').CommandLine`,
          ],
        ]
      : ["/bin/ps", ["-ww", "-o", "command=", "-p", String(pid)]];
  try {
    return execFileSync(file, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
      windowsHide: true,
    });
  } catch {
    return "";
  }
}

/**
 * True only if the stored process id still belongs to the CLI downloading this
 * book. The system can hand a finished process's id to an unrelated one.
 */
function isOurProcess(record: DownloadRecord): boolean {
  return (
    processExists(record) &&
    commandLine(record.pid!).includes(`download ${record.bookId} `)
  );
}

/**
 * For display. Recent progress output is proof enough; once it goes quiet,
 * confirm the process (at most every 30 seconds, as the check is not free).
 */
function isRunning(dir: string, record: DownloadRecord): boolean {
  if (!processExists(record)) return false;
  const lastOutput = modifiedAt(logPath(dir, record.key)) ?? 0;
  if (Date.now() - lastOutput < RECHECK_AFTER_MS) return true;
  const cached = verified.get(record.key);
  if (cached && Date.now() - cached.at < RECHECK_AFTER_MS) return cached.ours;
  const ours = isOurProcess(record);
  verified.set(record.key, { at: Date.now(), ours });
  return ours;
}

/**
 * Deletes partial files the CLI left in the download folder when it was killed
 * without a chance to clean up (Windows). Only files created between `from`
 * and `to`, so a download started later is never touched.
 */
export function removePartials(downloadDir: string, from: number, to: number) {
  const folder = downloadDir.startsWith("~")
    ? downloadDir.replace("~", homedir())
    : downloadDir;
  try {
    for (const name of readdirSync(folder)) {
      if (!/^\.zlib-.*\.part$/.test(name)) continue;
      try {
        const born = statSync(join(folder, name)).birthtimeMs;
        if (born >= from && born <= to) {
          rmSync(join(folder, name), { force: true });
        }
      } catch {
        // Still in use or already gone.
      }
    }
  } catch {
    // The folder does not exist.
  }
}

function cleanUpAfterKill(dir: string, record: DownloadRecord, killed: number) {
  if (process.platform !== "win32" || !record.downloadDir) return;
  // With another download running, its partial file can't be told apart.
  const busy = listDownloads(dir).some(
    (d) => d.key !== record.key && d.status === "downloading",
  );
  if (busy) return;
  removePartials(
    record.downloadDir,
    (record.startedAt ?? killed) - 2000,
    killed,
  );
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

/** Works out the current state of a download from its files. Never writes. */
function resolve(dir: string, record: DownloadRecord): Download {
  if (record.status !== "downloading" && record.status !== "cancelled") {
    return record;
  }

  // Check the process before reading its output: the other order could miss a
  // result written between the two and report a finished download as failed.
  const alive = record.status === "downloading" && isRunning(dir, record);
  const result = parseResult(readText(outPath(dir, record.key)));
  const log = readText(logPath(dir, record.key));

  if (result) {
    return {
      ...record,
      status: "completed",
      path: result.path,
      finishedAt: modifiedAt(outPath(dir, record.key)),
    };
  }
  // A saved file wins over a cancel that arrived too late.
  if (record.status === "cancelled") return record;
  if (alive) return { ...record, ...parseProgress(log) };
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
  for (const path of [recordPath, logPath, outPath]) {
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
    const out = openSync(outPath(dir, record.key), "w");
    const log = openSync(logPath(dir, record.key), "w");
    const windows = process.platform === "win32";
    const child = spawn(
      zlibPath,
      ["download", record.bookId, "--dir", downloadDir, "--json"],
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
      downloadDir,
      startedAt: Date.now(),
    };
    writeRecord(dir, started);

    let settled = false;
    const settle = (spawnError?: Error) => {
      if (settled) return;
      settled = true;
      const current = readRecord(dir, record.key);
      const result = parseResult(readText(outPath(dir, record.key)));
      const finishedAt = Date.now();

      // Checked first: a finished file counts even if a cancel raced it.
      if (result) {
        if (current) {
          writeRecord(dir, {
            ...started,
            status: "completed",
            path: result.path,
            finishedAt,
          });
        }
        done(result.path);
        return;
      }
      if (current?.status === "cancelled") {
        cleanUpAfterKill(dir, started, current.finishedAt ?? finishedAt);
        fail(new Error("Canceled"));
        return;
      }
      const error =
        spawnError?.message ??
        parseError(readText(logPath(dir, record.key))) ??
        "The download was interrupted.";
      if (current) {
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

export function cancelDownload(dir: string, key: string) {
  const record = readRecord(dir, key);
  if (!record) return;
  if (record.status !== "downloading" && record.status !== "waiting") return;
  // It may have finished since the list was last drawn.
  if (parseResult(readText(outPath(dir, key)))) return;

  // Never signal a process id without confirming it is still this download.
  const running = record.status === "downloading";
  if (running && !isOurProcess(record)) return;

  const cancelledAt = Date.now();
  writeRecord(dir, {
    ...record,
    status: "cancelled",
    finishedAt: cancelledAt,
  });
  if (!running) return;
  try {
    // SIGINT lets the CLI delete its partial file before exiting. Windows
    // ends the process outright, so the file is removed here afterwards.
    process.kill(record.pid!, "SIGINT");
  } catch {
    // It finished in the meantime.
  }
  if (process.platform === "win32") {
    setTimeout(() => cleanUpAfterKill(dir, record, cancelledAt), 1000);
  }
}

/** True if a waiting record has not been cancelled or removed. */
export function isStillWaiting(dir: string, key: string): boolean {
  return readRecord(dir, key)?.status === "waiting";
}

export function isActive(dir: string, bookId: string): boolean {
  return listDownloads(dir).some(
    (d) =>
      d.bookId === bookId &&
      (d.status === "downloading" || d.status === "waiting"),
  );
}
