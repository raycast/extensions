import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DownloadInit, DownloadSnapshot } from "../download-session.js";
import type { GalleryDownloadOptions } from "../gallerydl.js";
import type { YouTubeSessionKind } from "../limit-constants.js";
import type { LinkedFile, LinkedFilesResult } from "../linked-files.js";
import type { FinishTarget } from "../live-finish.js";
import type { MarkdownSaveResult, PageMarkdown } from "../page-markdown.js";
import type { LocalOrder, LocalStep } from "../local-transcript.js";
import type { NoTranscriptReason, TranscriptTools } from "../transcript-core.js";
import type { VisitorSpec } from "../visitor.js";
import type { CleanupState, ThumbnailDownloadArgs, VideoDownloadArgs, VideoDownloadResult } from "../ytdlp.js";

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
/** How fresh the watching or viewing file must be for the worker to leave the outcome to that command. */
export const WATCH_FRESH_MS = 5000;
/** `{ schema: 1, at }`: the job waits for a free slot. Written once a start has won its election. */
export const QUEUED_FILE = "queued";
/**
 * `{ schema: 1, at, run? }`: somebody started (or is starting) the job's worker. Made exclusively, so a waiting job is
 * started by exactly one pump; `at` is when its worker's start began, which the start grace counts from. `run` names
 * that start: its worker is told it (`run:<id>`), and a worker whose start is no longer the marker's (the job was
 * paused and resumed meanwhile, and another worker runs it now) leaves without touching anything.
 */
export const STARTED_FILE = "started";
/**
 * `{ schema: 1, at, reason: "user" | "blocked" | "interrupted" }`: the job is paused and waits for a resume, not for a
 * slot. `interrupted`: a direct file paused itself when its connection stayed lost (nobody asked for it).
 */
export const PAUSED_FILE = "paused";
/**
 * The paused marker under another name while one command resumes the job: renaming `paused` to `resuming.<id>` (an id
 * of that resume's own) is how a resume takes the job, so only one of two resumes goes on. The job still reads as
 * paused until the resume is done. Each claim has a name no other claim ever gets, so a command that found a claim
 * stale and renames it a moment later can only ever move that claim, never a fresh one made since (see `resumeJob`).
 * Plain `resuming` is the one claim earlier versions made.
 */
export const RESUMING_FILE = "resuming";

/** The resume claims in a job folder (see RESUMING_FILE), by name. */
export function resumeClaims(dir: string): string[] {
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return names.filter((name) => name === RESUMING_FILE || name.startsWith(`${RESUMING_FILE}.`));
}
/**
 * `{ schema: 1, at, run }`: one command is pausing a job whose worker is gone (putting its pictures back, rewriting its
 * state), or cleaning up a dead one. Made exclusively, so two such never undo each other's work; `run` is an id of the
 * holder's own, which tells its claim from any other.
 */
export const PAUSING_FILE = "pausing";
/** In the jobs root: `{ schema: 1, max: number | null }`, how many downloads run at once (null: no cap). */
export const QUEUE_FILE = "queue.json";

export type MarkerFile = { schema: 1; at: number; run?: string };
export type PausedMarker = MarkerFile & { reason: "user" | "blocked" | "interrupted" };
export type QueueFile = { schema: 1; max: number | null };

/**
 * What a job's stop file says, undefined without one. An empty file is a cancel (what the first workers were stopped
 * with); a word this version does not know is `unknown`, which a download takes for a cancel and a recording ignores:
 * a recording is never discarded on a word nobody meant as a Discard Recording.
 */
export type StopFileMode = "cancel" | "finish" | "pause" | "unknown";

export function readStopMode(dir: string): StopFileMode | undefined {
  let text: string;
  try {
    text = fs.readFileSync(path.join(dir, STOP_FILE), "utf8").trim();
  } catch {
    return undefined;
  }
  if (text === "" || text === "cancel") return "cancel";
  if (text === "finish" || text === "pause") return text;
  return "unknown";
}

/** The argument a worker is started with to name its start (see `STARTED_FILE`). */
export const RUN_ARG_PREFIX = "run:";

/**
 * Whether the job's worker start is still the one named `run`: "other" when the `started` marker is gone or names
 * another start, "unknown" when it is there but cannot be read (a moment in which it is being written).
 */
export function startOwner(dir: string, run: string): "mine" | "other" | "unknown" {
  const file = path.join(dir, STARTED_FILE);
  const marker = readJson<MarkerFile>(file);
  if (marker) return marker.run === run ? "mine" : "other";
  return fs.existsSync(file) ? "unknown" : "other";
}

/**
 * Write the paused marker unless the job has one (a first marker's reason stands). False when it could not be written.
 */
export function publishPaused(dir: string, reason: PausedMarker["reason"]): boolean {
  try {
    publishJsonExclusive(path.join(dir, PAUSED_FILE), { schema: 1, at: Date.now(), reason } satisfies PausedMarker);
    return true;
  } catch {
    return false;
  }
}
/**
 * `recovering.<n>`: a command found a live recording's worker dead and started worker number n to finish it. Made
 * exclusively, so one command starts each attempt; a worker that sees a number above the one it started with lets
 * the recording go (see `runJob`).
 */
export const RECOVERY_PREFIX = "recovering.";
/** How many times a dead recording is given a worker to finish it before its files are only named. */
export const MAX_RECOVERIES = 3;

export function recoveryFile(dir: string, attempt: number): string {
  return path.join(dir, `${RECOVERY_PREFIX}${attempt}`);
}

/** The latest finish of a dead recording that was started for this job: its number (0: none) and the time since. */
export function latestRecovery(dir: string, now: number = Date.now()): { attempt: number; ageMs?: number } {
  let attempt = 0;
  for (let n = 1; n <= MAX_RECOVERIES + 1; n++) {
    if (!fs.existsSync(recoveryFile(dir, n))) break;
    attempt = n;
  }
  return { attempt, ageMs: attempt > 0 ? ageMs(recoveryFile(dir, attempt), now) : undefined };
}

export type JobReservation = { id: string; bucket: "guest" | "account"; count: number };
type JobSpecBase = {
  schema: 1;
  runId: string;
  key: string;
  createdAt: number;
  init: DownloadInit;
  notify: boolean;
  /**
   * The worker that runs it, set by `startJob` for every job: a pump in another process (a finishing worker, another
   * command) starts it with this, since a waiting job may start long after its command has gone.
   */
  worker?: { path: string; execPath?: string };
  /**
   * One of several links queued together (Download Links). With `oneAtATime`, a pump starts it only while no other
   * job of the same batch for the same site runs. `notify`: the notification preference when the batch was made; the
   * batch then gets one notification when its last job ends (each of its jobs has `notify: false`).
   */
  batch?: { id: string; size: number; site: string; oneAtATime: boolean; notify?: boolean };
  /**
   * One of a whole channel's many downloads: once saved it is not listed in Download History, whose few hundred
   * entries it would push everything else out of. The followed channel counts it (see `follow.ts`).
   */
  unlisted?: true;
};
export type VideoJobSpec = JobSpecBase & {
  kind: "video";
  gif?: boolean;
  binaryPath: string;
  options: Omit<
    VideoDownloadArgs,
    "abortSignal" | "onFileSaved" | "onSpawn" | "onCleanupState" | "finishSignal" | "onRecordingFiles" | "pauseSignal"
  >;
  /**
   * A live recording (with `options.live`): how the worker finishes it once the tool has stopped (the ffmpeg is
   * also what a settle after a crash finishes it with), the free space below which it stops and saves, and how
   * long it waits for a stream that hasn't started.
   */
  live?: {
    finish: { ffmpegPath: string; target: FinishTarget; title?: string };
    minFreeBytes: number;
    waitGiveUpMs?: number;
    /**
     * The worker that ran it, set by `startJob`: a settle after a crash starts it again to finish the recording,
     * which can take minutes and must outlive the command that noticed.
     */
    worker?: { path: string; execPath?: string };
  };
  images?: ImagesInstead;
  /** The link is downloaded as a list (changes the headless outcome wording). */
  list: boolean;
  noun: "video" | "file";
  verb: "Download" | "Run";
  reservation?: JobReservation;
  youtube?: { cookiesFromBrowser?: string; session: YouTubeSessionKind };
};
/** What the finished job is called: the form and Fast Download word it differently. */
export type JobTitles = { done: string; failed: string };
export type GalleryJobSpec = JobSpecBase & {
  kind: "gallery";
  binaryPath: string;
  options: Omit<GalleryDownloadOptions, "abortSignal" | "onSpawn" | "pauseSignal">;
  titles: JobTitles;
  /** What to say when the site wants a login; the command knows which browser is set. */
  loginHint: string;
};
/**
 * What a link of Download Links is downloaded as when gallery-dl finds images there: a post on X or TikTok can be photos
 * instead of a video, and a site the extension has no list of can be a gallery instead of a page. The worker asks when
 * the job's turn comes, and the job is a gallery's from then on (see `asGallery`).
 */
export type ImagesInstead = Pick<GalleryJobSpec, "binaryPath" | "options" | "titles" | "loginHint">;
/**
 * What a page of Download Links is downloaded as when yt-dlp reads it as a video of its own site (a TED talk, a Loom
 * recording). Asked, like `ImagesInstead`, when the job's turn comes; the job is a video's from then on (`asVideo`).
 */
export type VideoInstead = Pick<VideoJobSpec, "init" | "binaryPath" | "options" | "list" | "noun" | "verb">;
export type WebsiteJobSpec = JobSpecBase & {
  kind: "website";
  images?: ImagesInstead;
  video?: VideoInstead;
  url: string;
  folder: string;
  save:
    | { mode: "markdown"; localImages: boolean }
    | { mode: "html"; binaryPath: string; noJavaScript: boolean; idleMs: number };
  /** Who the page is asked for as (see `Visitor`). */
  visitor?: VisitorSpec;
  /** Save the files the page links to: `files` when the form listed and picked them, otherwise the page is read for them. */
  linked?: { files?: LinkedFile[] };
  titles: JobTitles;
};
export type ThumbnailJobSpec = JobSpecBase & {
  kind: "thumbnail";
  binaryPath: string;
  options: Omit<ThumbnailDownloadArgs, "abortSignal" | "onSpawn">;
};
export type TranscriptJobSpec = JobSpecBase & {
  kind: "transcript";
  url: string;
  folder: string;
  language: string;
  tools: Omit<TranscriptTools, "scratchRoot">;
  cookiesFromBrowser?: string;
  /** The browser whose login is used once the site has refused a guest (see `orWithLogin`). */
  loginIfRefused?: string;
  /**
   * Only the Download form's Transcript, with Transcript: Transcribe Locally Without Captions on, on a computer that
   * can: a video without any captions (`NoTranscriptError` with reason `none`) is transcribed here from its audio, on
   * a Mac with desertant and on Windows with Whisper (see `local-transcript.ts`). `maxSeconds`: the cap (undefined: No
   * Limit). Without it the job gives captions only, as it always did.
   */
  local?: LocalOrder;
  /** The YouTube hour's slot the form held for the audio download that may come (see `local`). */
  reservation?: JobReservation;
  youtube?: { cookiesFromBrowser?: string; session: YouTubeSessionKind };
};
/** A link straight to a file, downloaded by the worker's own HTTP code (see `direct-download.ts`). */
export type FileJobSpec = JobSpecBase & {
  kind: "file";
  url: string;
  folder: string;
  titles: JobTitles;
  /** Who the file is asked for as when the site keeps it from guests (see `Visitor`). */
  visitor?: VisitorSpec;
  /** A batch's same-site file waits this long first (with the limits on), as its videos do through yt-dlp's sleeps. */
  politeWaitMs?: number;
  /**
   * What Fast Download and Download Links did with such a link before files were taken: save it as a web page. A link
   * that ends in a file's extension may be a page about the file (a repository's file view, a wiki's file page); when
   * it answers with a page, that page is saved this way in the same job instead of the download failing. The form's
   * File carries none: there the person chose File.
   */
  page?: Pick<WebsiteJobSpec, "folder" | "save" | "linked" | "titles"> & { format?: string };
};
export type JobSpec =
  VideoJobSpec | GalleryJobSpec | WebsiteJobSpec | ThumbnailJobSpec | TranscriptJobSpec | FileJobSpec;

/** What stays of a job whose link turned out to be something else. */
function baseOf(spec: JobSpec): Omit<JobSpecBase, "init"> {
  const { schema, runId, key, createdAt, notify, worker, batch } = spec;
  return { schema, runId, key, createdAt, notify, ...(worker ? { worker } : {}), ...(batch ? { batch } : {}) };
}

/** The job as the gallery its link turned out to be, in the folder its images go to. */
export function asGallery(spec: JobSpec, images: ImagesInstead): GalleryJobSpec {
  return {
    ...baseOf(spec),
    ...images,
    kind: "gallery",
    init: { kind: "gallery", url: spec.init.url, folder: images.options.destination },
  };
}

/** The job as the video its page turned out to be. */
export function asVideo(spec: JobSpec, video: VideoInstead): VideoJobSpec {
  return { ...baseOf(spec), ...video, kind: "video" };
}

/** A live recording: a video job told to record (`options.live`). */
export function isLiveSpec(spec: JobSpec): spec is VideoJobSpec & { options: { live: object } } {
  return spec.kind === "video" && spec.options.live !== undefined;
}
/**
 * A running job of this kind can be paused and resumed from what is on disk: a video (yt-dlp goes on from its
 * `.part` files, a list skips what it saved), a gallery (gallery-dl skips saved files) or a direct file (a Range
 * request goes on from its `.part`). Not a recording (it has Stop and Save) nor the kinds that take seconds (a
 * webpage, a thumbnail, a transcript).
 */
export function isPausableSpec(spec: JobSpec): boolean {
  return (spec.kind === "video" && !isLiveSpec(spec)) || spec.kind === "gallery" || spec.kind === "file";
}

export function discardGifWork(dir: string): void {
  try {
    fs.rmSync(path.join(dir, "gif"), { recursive: true, force: true });
  } catch {
    return;
  }
}
export const JOB_KINDS = ["video", "gallery", "website", "thumbnail", "transcript", "file"] as const;

export type GalleryValue = { files: number };
export type WebsiteValue = {
  filePath: string;
  title?: string;
  images?: MarkdownSaveResult["images"];
  archive?: PageMarkdown["archive"];
  linked?: LinkedFilesResult;
};
export type ThumbnailValue = { filePath: string };
/** `local`: transcribed on this computer from the audio (one audio download from the site), not from captions. */
export type TranscriptValue = { filePath: string; title: string; local?: true };
/** `page`: the link answered with a web page and was saved as one (`filePath` is the page's). */
export type FileValue = { filePath: string; bytes: number; page?: WebsiteValue };
export type JobValues = {
  video: VideoDownloadResult;
  gallery: GalleryValue;
  website: WebsiteValue;
  thumbnail: ThumbnailValue;
  transcript: TranscriptValue;
  file: FileValue;
};
export type JobValue = JobValues[keyof JobValues];

export type ProcessRef = { pid: number; startedAt: string };
export type JobState = {
  schema: 1;
  runId: string;
  worker: ProcessRef;
  heartbeatAt: number;
  snapshot: DownloadSnapshot;
  savedCount: number;
  /**
   * The files a video's runs saved, so far and in every paused run before this one: a file a resumed run reports
   * again (it was saved just as the pause came) is counted once. Missing in a state from before pause existed.
   */
  savedFiles?: string[];
  children: ProcessRef[];
  cleanup: CleanupState;
  /**
   * A live recording: what it is doing, and the files that hold it, which a settle after a crash finishes instead
   * of deleting (they need not all exist). While recording, every file yt-dlp may be writing it to; while
   * finishing, what is being finished; after a finish that failed, what was kept.
   */
  live?: LiveState;
};
export type LiveState = { phase: "waiting" | "recording" | "finishing"; leftovers: string[] };
export type JobError = {
  name:
    | "AbortError"
    | "LiveStreamError"
    | "InterruptedError"
    | "GalleryDownloadError"
    | "NoTranscriptError"
    | "LocalTranscriptError"
    | "FinishError"
    | "StreamNotStartedError"
    | "Error";
  message: string;
  /** GalleryDownloadError: the files saved before it failed. */
  files?: number;
  /** NoTranscriptError: why there is none. */
  reason?: NoTranscriptReason;
  /** LocalTranscriptError: the step a transcript made on this computer ended at. */
  step?: LocalStep;
  /**
   * FinishError, and an InterruptedError of a recording that could not be finished after its worker died: the files
   * that hold the recording, left where they are. An AbortError of a recording saved in parts: the finished parts,
   * which a discard leaves in their folder.
   */
  kept?: string[];
};
export type JobResult = {
  schema: 1;
  runId: string;
  finishedAt: number;
  savedCount: number;
  outcome: { ok: true; value: JobValue } | { ok: false; error: JobError };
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

type Listed = { kind: JobSpec["kind"]; init: DownloadInit; options?: object };

/** The items of a gallery or a list this job was told to download; undefined when it takes all of it, or is neither. */
export function pickedItems({ kind, options }: Listed): number[] | undefined {
  if (kind === "gallery") return (options as GalleryJobSpec["options"]).items;
  if (kind === "video") return (options as VideoJobSpec["options"]).playlist?.items;
  return undefined;
}

/**
 * What every download of one gallery or list into one folder shares, whichever items each was told to take; undefined
 * for a single file. Two of them may both hold an item and write the same `.part`, so they run one after the other.
 */
export function listTarget(job: Listed): string | undefined {
  const { kind, options, init } = job;
  if (kind !== "gallery" && !(kind === "video" && (options as VideoJobSpec["options"]).playlist)) return undefined;
  return JSON.stringify([init.kind, init.url, init.folder]);
}

/** One key per download. `items`: only these of a gallery or a list; another pick from it is another download. */
export function jobKey(o: {
  kind: string;
  url: string;
  folder: string;
  format?: string;
  items?: readonly number[];
}): string {
  const items = [...new Set(o.items)].sort((a, b) => a - b);
  const material = JSON.stringify([o.kind, o.url, o.folder, o.format ?? "", ...(items.length > 0 ? [items] : [])]);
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
