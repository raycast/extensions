import path from "node:path";
import { isLoginRequiredError } from "./gallerydl.js";
import {
  type FileValue,
  type GalleryValue,
  type JobError,
  type JobResult,
  type JobSpec,
  type ThumbnailValue,
  type TranscriptValue,
  type WebsiteValue,
  isLiveSpec,
} from "./jobs/files.js";
import { localFailureTitle } from "./local-transcript.js";
import { archiveNote, imagesNote, linkedFilesNote } from "./save-notes.js";
import { errorSummary } from "./run.js";
import type { VideoDownloadResult } from "./ytdlp.js";
import { VideoOutcome, describeVideoOutcome } from "./video-outcome.js";

export type JobOutcome = VideoOutcome;

/** The endings every kind words alike; undefined for an error the kind words itself. */
function commonFailure(error: JobError): JobOutcome | undefined {
  if (error.name === "AbortError") return { status: "cancelled", title: "Cancelled" };
  if (error.name === "InterruptedError") {
    return { status: "failed", title: "Download Interrupted", message: error.message };
  }
  if (error.name === "LiveStreamError") {
    return { status: "failed", title: error.message, message: "Try again once the stream has ended." };
  }
  return undefined;
}

/** A saved page's outcome: its name, and what was saved with it and what wasn't. */
export function savedPage(title: string, value: WebsiteValue): JobOutcome {
  const { filePath, images, linked, archive } = value;
  const message = [path.basename(filePath), imagesNote(images), linkedFilesNote(linked), archiveNote(archive)]
    .filter(Boolean)
    .join(" · ");
  return { status: "done", title, message, filePath };
}

/** A saved file's outcome: its name as the message, and the path when there is one. */
function savedFile(title: string, filePath: string): JobOutcome {
  return filePath ? { status: "done", title, message: path.basename(filePath), filePath } : { status: "done", title };
}

/**
 * How many downloads a finished job counts against YouTube's hourly limit, wherever its reservation is settled (the
 * command that watched it, or the settle step). A download counts the files it saved. A recording that began (yt-dlp
 * got to the stream itself) counts one whatever ended it, Discard Recording and a conversion that failed with the
 * files kept included: it fetched from the site all the same. A wait that ended before the stream started counts
 * none. `savedCount` itself stays the files saved: the outcome's wording reads it.
 */
export function downloadsCounted(
  spec: JobSpec,
  result: Pick<JobResult, "outcome" | "savedCount" | "snapshot">,
): number {
  if (spec.kind === "transcript") return transcriptDownloads(spec, result);
  if (!isLiveSpec(spec)) return result.savedCount;
  if (result.savedCount > 0) return 1;
  const { outcome, snapshot } = result;
  if (outcome.ok && (outcome.value as VideoDownloadResult).filePath) return 1;
  if (!outcome.ok && (outcome.error.kept?.length ?? 0) > 0) return 1;
  // `record` once yt-dlp named the stream's file or ffmpeg reported what it recorded; `process` once it was being
  // saved. A wait stays at `wait` (or `prepare`, stopped before yt-dlp said it waits) until the stream starts.
  if (snapshot.stage === "record" || snapshot.stage === "process") return 1;
  return (snapshot.live?.seconds ?? 0) > 0 || (snapshot.downloadedBytes ?? 0) > 0 ? 1 : 0;
}

/**
 * A transcript job counts against the hour only for the audio download of a transcript made on this computer: one when it
 * was made, or when it failed or was stopped after the audio had begun to arrive (the site sent it all the same).
 * Captions count nothing, as they never did.
 */
export function transcriptDownloads(
  spec: JobSpec & { kind: "transcript" },
  result: Pick<JobResult, "outcome" | "snapshot">,
): number {
  if (!spec.local) return 0;
  const { outcome, snapshot } = result;
  if (outcome.ok) return (outcome.value as TranscriptValue).local ? 1 : 0;
  return (snapshot?.downloadedBytes ?? 0) > 0 ? 1 : 0;
}

/** What a finished job says in the history, in a notification and in a view that did not start it. */
export function describeJobOutcome(
  spec: JobSpec,
  result: Pick<JobResult, "outcome" | "savedCount">,
  notice?: { title: string; message: string },
): JobOutcome {
  const { outcome } = result;
  // The worker writes the value its kind's runner returned, so the spec's kind says what the value is.
  if (spec.kind === "video") {
    return describeVideoOutcome({
      outcome: outcome.ok ? { ok: true, value: outcome.value as VideoDownloadResult } : outcome,
      savedCount: result.savedCount,
      list: spec.list,
      noun: spec.noun,
      verb: spec.verb,
      folder: spec.init.folder,
      notice,
      ...(spec.options.live ? { live: { maxSeconds: spec.options.live.maxSeconds } } : {}),
    });
  }

  if (!outcome.ok) {
    const common = commonFailure(outcome.error);
    if (common) return common;
  }

  switch (spec.kind) {
    case "gallery": {
      if (outcome.ok) {
        const { files } = outcome.value as GalleryValue;
        return files > 0
          ? { status: "done", title: spec.titles.done, message: `${files} files` }
          : {
              status: "failed",
              title: "Nothing downloaded",
              message: "gallery-dl found no new files — they may already exist, or the gallery needs a login.",
            };
      }
      const { error } = outcome;
      if (isLoginRequiredError(new Error(error.message))) {
        return { status: "failed", title: "Login Required", message: spec.loginHint };
      }
      // The same words the form and Fast Download use for a gallery that stopped part way.
      const saved =
        error.files && error.files > 0
          ? `${error.files} file${error.files === 1 ? "" : "s"} saved before the failure. `
          : "";
      return { status: "failed", title: spec.titles.failed, message: saved + errorSummary(error.message) };
    }
    case "website": {
      if (!outcome.ok)
        return { status: "failed", title: spec.titles.failed, message: errorSummary(outcome.error.message) };
      return savedPage(spec.titles.done, outcome.value as WebsiteValue);
    }
    case "thumbnail": {
      if (!outcome.ok)
        return { status: "failed", title: "Download Failed", message: errorSummary(outcome.error.message) };
      return savedFile("Thumbnail Saved", (outcome.value as ThumbnailValue).filePath);
    }
    case "transcript": {
      if (outcome.ok) return savedFile("Transcript Saved", (outcome.value as TranscriptValue).filePath);
      const { error } = outcome;
      // No captions is an answer, not a failure of the download; captions that could not be fetched are.
      if (error.name === "NoTranscriptError" && error.reason !== "failed") {
        return { status: "failed", title: "Transcript Unavailable", message: error.message };
      }
      // A transcript made on this computer: its message is whole already (the audio download's is summarized).
      if (error.name === "LocalTranscriptError") {
        // The site refused the audio: the cooldown that started says when to try again.
        if (notice && error.step === "audio") return { status: "failed", title: notice.title, message: notice.message };
        return { status: "failed", title: localFailureTitle(error.step), message: error.message };
      }
      return { status: "failed", title: "Download Failed", message: errorSummary(error.message) };
    }
    case "file": {
      if (!outcome.ok)
        return { status: "failed", title: spec.titles.failed, message: errorSummary(outcome.error.message) };
      const value = outcome.value as FileValue;
      // The link was a page, and was saved as one: worded as the webpage it is.
      if (value.page) return savedPage(spec.page?.titles.done ?? "Saved", value.page);
      return savedFile(spec.titles.done, value.filePath);
    }
  }
}
