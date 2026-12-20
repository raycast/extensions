import path from "node:path";
import { isLoginRequiredError } from "./gallerydl.js";
import type {
  GalleryValue,
  JobError,
  JobResult,
  JobSpec,
  ThumbnailValue,
  TranscriptValue,
  WebsiteValue,
} from "./jobs/files.js";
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

/** A saved file's outcome: its name as the message, and the path when there is one. */
function savedFile(title: string, filePath: string): JobOutcome {
  return filePath ? { status: "done", title, message: path.basename(filePath), filePath } : { status: "done", title };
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
      const { filePath, images, linked, archive } = outcome.value as WebsiteValue;
      const message = [path.basename(filePath), imagesNote(images), linkedFilesNote(linked), archiveNote(archive)]
        .filter(Boolean)
        .join(" · ");
      return { status: "done", title: spec.titles.done, message, filePath };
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
      return { status: "failed", title: "Download Failed", message: errorSummary(error.message) };
    }
  }
}
