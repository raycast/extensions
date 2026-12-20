import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DownloadInit, DownloadSnapshot } from "../download-session.js";
import type { YouTubeSessionKind } from "../limit-constants.js";
import type { CleanupState, VideoDownloadArgs, VideoDownloadResult } from "../ytdlp.js";

// This module ends up in the worker bundle, so it only imports types from the download modules and nothing that
// reaches Raycast or React.

export const JOB_SCHEMA = 1;
export const JOB_FILE = "job.json";
export const STATE_FILE = "state.json";
export const RESULT_FILE = "result.json";
export const CLAIMED_FILE = "result.claimed.json";
export const SETTLED_FILE = "settled";
export const STOP_FILE = "stop";
export const WATCH_FILE = "watching";
/** Kept fresh by a command that shows a job it does not own: no notification then, but it settles nothing. */
export const VIEW_FILE = "viewing";
export const LOG_FILE = "worker.log";

export type JobReservation = { id: string; bucket: "guest" | "account"; count: number };
export type VideoJobSpec = {
  schema: 1;
  runId: string;
  key: string;
  kind: "video";
  createdAt: number;
  init: DownloadInit;
  binaryPath: string;
  options: Omit<VideoDownloadArgs, "abortSignal" | "onFileSaved" | "onSpawn" | "onCleanupState">;
  /** The link is downloaded as a list (changes the headless outcome wording). */
  list: boolean;
  noun: "video" | "file";
  verb: "Download" | "Run";
  reservation?: JobReservation;
  youtube?: { cookiesFromBrowser?: string; session: YouTubeSessionKind };
  notify: boolean;
};
export type ProcessRef = { pid: number; startedAt: string };
export type JobState = {
  schema: 1;
  runId: string;
  worker: ProcessRef;
  heartbeatAt: number;
  snapshot: DownloadSnapshot;
  savedCount: number;
  children: ProcessRef[];
  cleanup: CleanupState;
};
export type JobError = { name: "AbortError" | "LiveStreamError" | "InterruptedError" | "Error"; message: string };
export type JobResult = {
  schema: 1;
  runId: string;
  finishedAt: number;
  savedCount: number;
  outcome: { ok: true; value: VideoDownloadResult } | { ok: false; error: JobError };
  snapshot: DownloadSnapshot;
};

const DIR_MODE = 0o700;
const FILE_MODE = 0o600;

export function jobsRoot(supportPath: string): string {
  return path.join(supportPath, "jobs");
}

export function jobDir(root: string, runId: string): string {
  return path.join(root, runId);
}

export function createJobDir(root: string, runId: string): string {
  const dir = jobDir(root, runId);
  // Windows ignores the mode; it is passed anyway so both platforms share one code path.
  fs.mkdirSync(dir, { recursive: true, mode: DIR_MODE });
  return dir;
}

export function listJobDirs(root: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.filter((e) => e.isDirectory()).map((e) => path.join(root, e.name));
}

export function jobKey(o: { kind: string; url: string; folder: string; format?: string }): string {
  const material = JSON.stringify([o.kind, o.url, o.folder, o.format ?? ""]);
  return createHash("sha256").update(material).digest("hex").slice(0, 32);
}

export function writeJsonAtomic(file: string, value: unknown): void {
  // The temp file sits next to the target so the rename never crosses a volume, and readers never see a partial file.
  const tmp = `${file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(value), { mode: FILE_MODE });
    fs.renameSync(tmp, file);
  } catch (error) {
    // The removal can fail too (EPERM on Windows); the write or rename error is the one worth reporting.
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      /* the temp file stays behind */
    }
    throw error;
  }
}

/**
 * Write `value` to `file` only if no file has that name yet: true when this call published it, false when the name was
 * taken. Readers see the whole file or none. Any other failure throws, so the caller may try again.
 */
export function publishJsonExclusive(file: string, value: unknown): boolean {
  const text = JSON.stringify(value);
  const tmp = `${file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmp, text, { mode: FILE_MODE });
    try {
      // A hard link puts the complete file under its name in one step, and fails when the name is taken.
      fs.linkSync(tmp, file);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "EEXIST") return false;
      // A volume without hard links: an exclusive create still refuses to replace the file, at the cost of a moment in
      // which a reader can see it half written (and treats it as absent).
      try {
        fs.writeFileSync(file, text, { mode: FILE_MODE, flag: "wx" });
        return true;
      } catch (fallback) {
        if ((fallback as NodeJS.ErrnoException)?.code === "EEXIST") return false;
        throw fallback;
      }
    }
  } finally {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      /* the temp file stays behind */
    }
  }
}

export function readJson<T extends { schema: number }>(file: string): T | undefined {
  try {
    const value: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
    // A file from another schema version is treated as absent rather than misread.
    if ((value as { schema?: unknown }).schema !== JOB_SCHEMA) return undefined;
    return value as T;
  } catch {
    return undefined;
  }
}

export function touch(file: string): void {
  const now = new Date();
  fs.closeSync(fs.openSync(file, "a", FILE_MODE));
  fs.utimesSync(file, now, now);
}

export function ageMs(file: string, now: number = Date.now()): number | undefined {
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  return stat ? now - stat.mtimeMs : undefined;
}
