import path from "node:path";
import { plural } from "./format.js";
import type { JobError } from "./jobs/files.js";
import { playlistOutcome } from "./playlist-outcome.js";
import { errorSummary } from "./run.js";
import type { LiveEnd } from "./live.js";
import type { VideoDownloadResult } from "./ytdlp.js";

/** A video job's outcome, with the value a video download returns. */
export type VideoJobOutcome = { ok: true; value: VideoDownloadResult } | { ok: false; error: JobError };

export type VideoOutcome = {
  status: "done" | "failed" | "cancelled";
  title: string;
  message?: string;
  filePath?: string;
  /** Set for a list that ended well: how many files it saved (0 when all were there already), and their folder. */
  list?: { items: number; folder: string };
};

/** What a finished video job says in the history and in a notification, with no toast to write to. */
export function describeVideoOutcome(o: {
  outcome: VideoJobOutcome;
  savedCount: number;
  list: boolean;
  noun: "video" | "file";
  verb: "Download" | "Run";
  folder: string;
  /** The YouTube cooldown this result started, when it did. */
  notice?: { title: string; message: string };
  /** A live recording, with its length cap in seconds when it had one. */
  live?: { maxSeconds?: number };
}): VideoOutcome {
  const { outcome, noun, verb, notice } = o;
  if (o.live) return describeRecordingOutcome(outcome, o.live, notice);
  // A failure the commands treat as a plain error: the cooldown's own words when it started one.
  const failed = (message: string): VideoOutcome =>
    notice
      ? { status: "failed", title: notice.title, message: notice.message }
      : { status: "failed", title: "Download Failed", message: errorSummary(message) };

  if (!outcome.ok) {
    const { error } = outcome;
    if (error.name === "AbortError") {
      // A stopped playlist keeps what it saved: say so, and how to get the rest.
      return o.list && o.savedCount > 0
        ? {
            status: "cancelled",
            title: "Cancelled",
            message: `${plural(o.savedCount, noun)} saved. ${verb} it again for the rest: saved ones are skipped.`,
          }
        : { status: "cancelled", title: "Cancelled" };
    }
    if (error.name === "LiveStreamError") {
      return { status: "failed", title: error.message, message: "Try again once the stream has ended." };
    }
    if (error.name === "InterruptedError") {
      return { status: "failed", title: "Download Interrupted", message: error.message };
    }
    return failed(error.message);
  }

  const { filePath, files, total, failure, alreadySaved = 0, blocked, more } = outcome.value;
  const wasList = o.list || files.length > 1 || (total ?? 0) > 1;
  // One video whose file is there although yt-dlp failed after it: a failed download, as Fast Download says.
  if (failure && !wasList) return failed(failure);
  // A list with one new video and nothing else to say is the plain "Downloaded" below, with its file.
  if (wasList && !(files.length === 1 && !failure && !more && alreadySaved === 0)) {
    const result = playlistOutcome({
      saved: files.length,
      alreadySaved,
      total,
      failure,
      blocked,
      notice,
      noun,
      verb,
      more,
    });
    if (!result.ok) return { status: "failed", title: result.title, message: result.message };
    const folders = new Set(files.map((file) => path.dirname(file)));
    const folder = folders.size === 1 ? path.dirname(files[0]) : o.folder;
    return { status: "done", title: result.title, message: result.message, list: { items: files.length, folder } };
  }
  if (!filePath) return { status: "done", title: "Downloaded", message: "Video" };
  return { status: "done", title: "Downloaded", message: path.basename(filePath), filePath };
}

/** `1:02:03`, or `0:00:41`: a recording's length. */
export function clockTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(total / 3600)}:${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
}

/** A line of ffmpeg's statistics (`frame=… size=… time=… bitrate=… speed=…`). */
const STATS_RE = /(?:^|\s)(?:frame|size|time|bitrate|speed)=/;

/**
 * The tool's own error from what it printed. A from-now recording's error output is mostly ffmpeg's statistics
 * (`frame=… size=…`), which say nothing to a person, so its `ERROR:` lines are what counts, and without one whatever
 * is not statistics; undefined when nothing is left.
 */
function recordingError(text: string | undefined): string | undefined {
  const lines = (text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const errors = lines.filter((line) => /^ERROR:/i.test(line));
  const said = errors.length > 0 ? errors : lines.filter((line) => !STATS_RE.test(line));
  return said.length > 0 ? errorSummary(said.join("\n")) : undefined;
}

function capText(maxSeconds: number | undefined): string {
  if (!maxSeconds) return "Stopped at the length limit.";
  const hours = maxSeconds / 3600;
  if (Number.isInteger(hours)) return `Stopped at the ${hours}-hour limit.`;
  const minutes = Math.round(maxSeconds / 60);
  return `Stopped at the ${minutes}-minute limit.`;
}

/** Why a saved recording ended, when it was not the person's own Stop and Save. */
function endText(
  endedBy: LiveEnd,
  failure: string | undefined,
  maxSeconds: number | undefined,
  notice: { title: string; message: string } | undefined,
): string | undefined {
  switch (endedBy) {
    case "finish":
      return undefined;
    case "ended":
      return "The stream ended.";
    case "cap":
      return capText(maxSeconds);
    case "disk":
      return "Stopped: the disk is almost full.";
    case "idle":
      return "The stream stopped responding; what was recorded is saved.";
    // A signal to the worker (a logout, a shutdown) is no stop the person asked for.
    case "stopped":
    case "interrupted":
      return "The recording was interrupted; what was recorded is saved.";
    case "blocked":
      return notice
        ? `${notice.title}: ${notice.message}`
        : "The site stopped sending the stream; what was recorded is saved.";
    case "error": {
      const error = recordingError(failure);
      return error
        ? `Stopped by an error; what was recorded is saved. ${error}`
        : "Stopped by an error; what was recorded is saved.";
    }
  }
}

/** A live recording's outcome: saved (and why it ended), kept unconverted, failed, or a stream that never started. */
function describeRecordingOutcome(
  outcome: VideoJobOutcome,
  live: { maxSeconds?: number },
  notice: { title: string; message: string } | undefined,
): VideoOutcome {
  if (!outcome.ok) {
    const { error } = outcome;
    if (error.name === "AbortError") return { status: "cancelled", title: "Cancelled" };
    if (error.name === "StreamNotStartedError") {
      return { status: "failed", title: "The Stream Didn't Start", message: error.message };
    }
    // Files that hold the recording but could not be made into the asked file: where they are, nothing more.
    if (error.kept && error.kept.length > 0) {
      const folder = path.dirname(error.kept[0]);
      const names = error.kept.map((file) => path.basename(file)).join(", ");
      return {
        status: "failed",
        title: "Recording Kept",
        message: `The recording could not be converted. It is in ${folder}: ${names}.`,
      };
    }
    // Died while waiting, or before anything was recorded: as any download that was interrupted.
    if (error.name === "InterruptedError") {
      return { status: "failed", title: "Download Interrupted", message: error.message };
    }
    if (notice) return { status: "failed", title: notice.title, message: notice.message };
    return {
      status: "failed",
      title: "Recording Failed",
      message: recordingError(error.message) ?? "The recording stopped before anything was saved.",
    };
  }
  const { filePath, live: result, failure } = outcome.value;
  if (!filePath) return { status: "done", title: "Recording Saved" };
  const parts = [path.basename(filePath)];
  if (result?.seconds !== undefined) parts.push(clockTime(result.seconds));
  const why = result ? endText(result.endedBy, failure, live.maxSeconds, notice) : undefined;
  if (why) parts.push(why);
  return { status: "done", title: "Recording Saved", message: parts.join(" · "), filePath };
}
