/**
 * Tracks downloads on disk so any command can show what is running and what
 * has finished. Each download has a record (<key>.json), the CLI's progress
 * output (<key>.log) and its result (<key>.out). One file per download means
 * concurrent commands never overwrite each other's state.
 */
import { spawn } from "child_process";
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
import { uptime } from "os";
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

const recordPath = (dir: string, key: string) => join(dir, `${key}.json`);
const logPath = (dir: string, key: string) => join(dir, `${key}.log`);
const outPath = (dir: string, key: string) => join(dir, `${key}.out`);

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
  const tmp = `${recordPath(dir, record.key)}.tmp`;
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

function isAlive(record: DownloadRecord): boolean {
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
  if (record.status !== "downloading") return record;

  // Check the process before reading its output: the other order could miss a
  // result written between the two and report a finished download as failed.
  const alive = isAlive(record);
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

      if (current?.status === "cancelled") {
        fail(new Error("Cancelled"));
        return;
      }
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
  const running = record.status === "downloading" && isAlive(record);
  writeRecord(dir, {
    ...record,
    status: "cancelled",
    finishedAt: Date.now(),
  });
  // SIGINT lets the CLI delete its partial file before exiting.
  if (running && record.pid) {
    try {
      process.kill(record.pid, "SIGINT");
    } catch {
      // It finished in the meantime.
    }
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
