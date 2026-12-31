import type { Video } from "../types.js";
import { hostnameOf } from "./detect.js";
import type { LivePhase } from "./download-session.js";
import { formatBytes, formatScheduled, plural } from "./format.js";
import type { VideoJobSpec } from "./jobs/files.js";
import {
  LIVE_MAX_HOURS,
  LIVE_MIN_FREE_BYTES,
  LIVE_RECORDINGS_AT_ONCE,
  LIVE_WAIT_GIVE_UP_MS,
  LIVE_WAIT_RANGE_SEC,
} from "./limit-constants.js";
import type { FileName } from "./file-name.js";
import type { FinishTarget } from "./live-finish.js";
import { type LiveOptions, isUpcomingStreamError, liveTemplateIn } from "./live.js";

// What the Download form and Fast Download decide about a live or upcoming stream: what is offered, what is
// refused and in which words, and the job a recording starts. No Raycast here, so the tests reach all of it.

/** A stream that is live, has not started, or has just ended and is not a video yet. */
export type LiveStatus = "live" | "upcoming" | "ended";

/** What yt-dlp's details say of a link: undefined for anything that isn't a stream now (a past one is a video). */
export function liveStatusOf(video: Pick<Video, "live_status"> | undefined): LiveStatus | undefined {
  switch (video?.live_status) {
    case "is_live":
      return "live";
    case "is_upcoming":
      return "upcoming";
    case "post_live":
      return "ended";
    default:
      return undefined;
  }
}

export const LIVE_TEXT = {
  recordAction: "Record Live Stream",
  waitAction: "Record When It Starts",
  endedTitle: "The stream just ended",
  endedMessage: "Its recording isn't ready yet. Try again later.",
  noTranscript: "A live stream has no transcript yet",
  toolRefusal: "This is a live stream. A recording has no fixed end, so start it from the Download command.",
  alreadyRecording: "Already Recording",
  fromStartInfo:
    "Records from the beginning of the stream, as far back as the site keeps it. With a length limit, that is the first hours of it.",
  noLimitWarning:
    "No recording limit is set. This records until the stream ends or you stop it, and can fill the disk.",
  recordingToast: "Recording…",
  waitingToast: "Waiting for the stream to start",
} as const;

/** `From the Start` is offered where yt-dlp can record a stream from its beginning: YouTube and Twitch. */
export function offersFromStart(url: string): boolean {
  const host = hostnameOf(url);
  return ["youtube.com", "youtu.be", "twitch.tv"].some((d) => host === d || host.endsWith(`.${d}`));
}

/**
 * The `Live: Maximum Recording Length` preference in seconds of recorded content: hours, or undefined for No Limit.
 * Anything it can't read keeps the default, so a recording never loses its limit by accident.
 */
export function maxRecordingSeconds(pref: unknown): number | undefined {
  if (pref === "none") return undefined;
  const hours = typeof pref === "string" && /^\d+$/.test(pref) ? Number(pref) : NaN;
  return (Number.isSafeInteger(hours) && hours > 0 ? hours : LIVE_MAX_HOURS) * 3600;
}

/**
 * The `Limits: Live Recordings at Once` preference: how many recordings, waiting ones included, may run at once;
 * undefined with every limit turned off (`Advanced: Disable Download Limits`).
 */
export function recordingsAtOnce(pref: unknown, limitsOn: boolean): number | undefined {
  if (!limitsOn) return undefined;
  const n = typeof pref === "string" && /^\d+$/.test(pref) ? Number(pref) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : LIVE_RECORDINGS_AT_ONCE;
}

/** The refusal of a start when `limit` recordings run already. */
export function alreadyRecordingMessage(limit: number): string {
  const runs = limit === 1 ? "One recording runs" : `${limit} recordings run`;
  return `${runs} at a time. Change this under Limits: Live Recordings at Once.`;
}

/** Why a recording can't start in a folder with `available` bytes free; undefined when it can (or nobody knows). */
export function recordingSpaceIssue(available: number | undefined, floor = LIVE_MIN_FREE_BYTES): string | undefined {
  if (available === undefined || available >= floor) return undefined;
  return `Less than ${formatBytes(floor)} is free in this folder, and a recording keeps growing. Free up space or choose another folder.`;
}

/** When a stream that has not started is scheduled to (epoch ms), when the site says. */
export function scheduledStart(video: Pick<Video, "live_status" | "release_timestamp">): number | undefined {
  const at = video.release_timestamp;
  return liveStatusOf(video) === "upcoming" && typeof at === "number" && at > 0 ? at * 1000 : undefined;
}

/** A stream's title without the date and minute yt-dlp adds to it while it is live. */
export function streamTitle(video: Pick<Video, "title" | "fulltitle">): string {
  return video.fulltitle?.trim() || video.title;
}

/** The form's line about the stream: live now, or not yet with when it is scheduled. */
export function liveStatusText(status: "live" | "upcoming", startsAt?: number, now = Date.now()): string {
  if (status === "live") return "This stream is live. The recording runs in the background until you stop it.";
  const when = startsAt ? ` (scheduled for ${formatScheduled(startsAt, now)})` : "";
  return `This stream hasn't started yet${when}. The recording starts when it does.`;
}

/** The form's line about the length limit: the limit, or the warning that there is none. */
export function liveLimitText(maxSeconds: number | undefined): string {
  if (maxSeconds === undefined) return LIVE_TEXT.noLimitWarning;
  const hours = maxSeconds / 3600;
  const span = Number.isInteger(hours) ? plural(hours, "hour") : plural(Math.round(maxSeconds / 60), "minute");
  return `Stops after ${span} of recording. Change this under Live: Maximum Recording Length.`;
}

/** The form's primary action for a stream: record it now, or once it starts. */
export function liveSubmitTitle(status: "live" | "upcoming"): string {
  return status === "upcoming" ? LIVE_TEXT.waitAction : LIVE_TEXT.recordAction;
}

/** Why a stream can't be had as `filetype`: one that just ended can't be had at all, a live one has no transcript. */
export function liveRefusal(
  status: LiveStatus | undefined,
  filetype: string,
): { title: string; message?: string } | undefined {
  if (!status) return undefined;
  if (status === "ended" && (filetype === "video" || filetype === "audio" || filetype === "transcript")) {
    return { title: LIVE_TEXT.endedTitle, message: LIVE_TEXT.endedMessage };
  }
  if (filetype === "transcript") return { title: LIVE_TEXT.noTranscript };
  return undefined;
}

const AUDIO_FORMATS = ["mp3", "m4a", "opus", "flac", "wav"] as const;
const CONTAINERS = ["mp4", "mkv", "webm"] as const;

/** The file a recording is finished into: the container asked for, or the audio format, as a download would be. */
export function finishTarget(o: { audio: boolean; container: string; audioFormat: string }): FinishTarget {
  if (o.audio) {
    const format = (AUDIO_FORMATS as readonly string[]).includes(o.audioFormat) ? o.audioFormat : "mp3";
    return { kind: "audio", format: format as (typeof AUDIO_FORMATS)[number] };
  }
  const container = (CONTAINERS as readonly string[]).includes(o.container) ? o.container : "mp4";
  return { kind: "video", container: container as (typeof CONTAINERS)[number] };
}

/** What a recording's job carries beyond a video's: where it goes, how it is recorded and finished, its first phase. */
export type RecordingParts = {
  outputTemplate: string;
  live: LiveOptions;
  spec: NonNullable<VideoJobSpec["live"]>;
  phase: LivePhase;
};

export const LIVE_PART_MINUTES = [5, 10, 15, 30, 60];

/**
 * The recording a form state or a Fast Download start asks for. A stream that has not started is waited for; from
 * the start only where `offersFromStart` allows it; the length limit as the preference says.
 */
export function recordingParts(o: {
  url: string;
  folder: string;
  status: "live" | "upcoming";
  audio: boolean;
  container: string;
  audioFormat: string;
  fromStart?: boolean;
  partMinutes?: number;
  maxSeconds?: number;
  ffmpegPath: string;
  title?: string;
  startedAt: Date;
  /** The Video: File Name template (for audio or video already); the default when unset. */
  fileName?: FileName;
}): RecordingParts {
  const live: LiveOptions = {};
  if (!o.audio && o.partMinutes && LIVE_PART_MINUTES.includes(o.partMinutes)) live.segmentSeconds = o.partMinutes * 60;
  else if (o.fromStart && offersFromStart(o.url)) live.fromStart = true;
  if (o.status === "upcoming") live.wait = { min: LIVE_WAIT_RANGE_SEC.min, max: LIVE_WAIT_RANGE_SEC.max };
  if (o.maxSeconds !== undefined) live.maxSeconds = o.maxSeconds;
  return {
    outputTemplate: liveTemplateIn(o.folder, o.startedAt, o.fileName),
    live,
    spec: {
      finish: {
        ffmpegPath: o.ffmpegPath,
        target: finishTarget(o),
        ...(o.title ? { title: o.title } : {}),
      },
      minFreeBytes: LIVE_MIN_FREE_BYTES,
      waitGiveUpMs: LIVE_WAIT_GIVE_UP_MS,
    },
    phase: o.status === "upcoming" ? "waiting" : "recording",
  };
}

/**
 * What a download that failed on a live stream (`LiveStreamError`) says. `skipped`: yt-dlp skipped a stream the form
 * did not know was live yet, which can be recorded once its details are in. Not for a playlist (`list`), every entry
 * of which it reached was live: a playlist is never recorded, so it says what it always said.
 */
export function liveStreamFailure(o: { message: string; skipped: boolean; list: boolean }): {
  title: string;
  message: string;
} {
  if (o.skipped && !o.list) {
    return {
      title: "This is a live stream",
      message: `Wait for its details to load, then choose ${LIVE_TEXT.recordAction}.`,
    };
  }
  return { title: o.message, message: "Try again once the stream has ended." };
}

/**
 * A video start that found a stream instead (Fast Download reads no details first): yt-dlp skipped a live one
 * (`LiveStreamError`), or YouTube refused one that has not started. Undefined for any other failure.
 */
export function streamFromFailure(error: unknown): "live" | "upcoming" | undefined {
  if (!(error instanceof Error)) return undefined;
  if (error.name === "LiveStreamError") return "live";
  return isUpcomingStreamError(error.message) ? "upcoming" : undefined;
}
