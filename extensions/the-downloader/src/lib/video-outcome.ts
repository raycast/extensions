import path from "node:path";
import { plural } from "./format.js";
import type { JobError } from "./jobs/files.js";
import { playlistOutcome } from "./playlist-outcome.js";
import { errorSummary } from "./run.js";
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
}): VideoOutcome {
  const { outcome, noun, verb, notice } = o;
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
