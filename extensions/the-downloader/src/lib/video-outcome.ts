import path from "node:path";
import { clockTime, plural } from "./format.js";
import type { JobError } from "./jobs/files.js";
import { playlistOutcome } from "./playlist-outcome.js";
import { errorSummary } from "./run.js";
import { type LiveEnd, liveToolError } from "./live.js";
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
  /** A recording that could not be converted: the first of the files that hold it. */
  kept?: string;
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

export { clockTime };

/**
 * The tool's own error from what it printed (see `liveToolError`): its `ERROR:` lines, never ffmpeg's statistics,
 * its chatter or the stream's address. Undefined when nothing is left.
 */
function recordingError(text: string | undefined): string | undefined {
  const said = liveToolError(text);
  return said ? errorSummary(said) : undefined;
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
    if (error.name === "AbortError") {
      // Discarded with parts already saved: those stay, so say how many and where.
      const saved = error.kept?.length ?? 0;
      if (!error.kept || !saved) return { status: "cancelled", title: "Cancelled" };
      const folder = path.dirname(error.kept[0]);
      return {
        status: "cancelled",
        title: "Cancelled",
        message: `${plural(saved, "saved video part")} kept in ${path.basename(folder)}.`,
        list: { items: saved, folder },
      };
    }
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
        kept: error.kept[0],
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
  const { filePath, files, live: result, failure } = outcome.value;
  if (!filePath) return { status: "done", title: "Recording Saved" };
  const parts = [path.basename(filePath)];
  const split = files?.length > 0 && files[0] !== filePath;
  if (split) parts.push(files.length === 1 ? "1 video part" : `${files.length} video parts`);
  if (result?.seconds !== undefined) parts.push(clockTime(result.seconds));
  const why = result ? endText(result.endedBy, failure, live.maxSeconds, notice) : undefined;
  if (why) parts.push(why);
  const partial = split && !!result?.leftovers.length;
  if (partial) parts.push("Some parts could not be finished. The originals are in .capture.");
  return {
    status: "done",
    title: partial ? "Recording Partially Saved" : "Recording Saved",
    message: parts.join(" · "),
    ...(split ? { list: { items: files.length, folder: filePath } } : { filePath }),
  };
}
