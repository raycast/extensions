import { getPreferenceValues } from "@raycast/api";
import { getVideoExtras } from "../config.js";
import { isYouTube } from "../detect.js";
import type { DownloadInit } from "../download-session.js";
import type { RateLimitCheck } from "../rate-limit.js";
import type { VideoDownloadArgs } from "../ytdlp.js";
import { NewJobOf, markSettled } from "./client.js";
import type { JobReservation, VideoJobSpec } from "./files.js";

// What a command hands the background worker: the same arguments it gave runVideoDownload, written to job.json. Only
// plain data survives that file, so everything that lives in the command (the abort signal, the callbacks) stays here;
// the worker sets up its own.

const COMMAND_ONLY = new Set([
  "abortSignal",
  "onFileSaved",
  "onSpawn",
  "onCleanupState",
  "finishSignal",
  "onRecordingFiles",
]);

function plainOptions(options: VideoDownloadArgs): VideoJobSpec["options"] {
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(options)) {
    // Anything else that cannot be written to a file is dropped too, so a field added to the arguments later can't
    // turn into an empty object in job.json.
    if (COMMAND_ONLY.has(key) || typeof value === "function" || value instanceof AbortSignal) continue;
    kept[key] = value;
  }
  return kept as VideoJobSpec["options"];
}

/** The login a run of yt-dlp gets once the site has refused a guest: none when it has one from the start. */
export function laterLogin(url: string, cookiesFromBrowser: string | undefined): { loginIfRefused?: string } {
  const { loginIfRefused } = cookiesFromBrowser ? {} : getVideoExtras(url);
  return loginIfRefused ? { loginIfRefused } : {};
}

/** Only the fields of a download's start, so a session's snapshot can be passed as well. */
export function initOf(init: DownloadInit): DownloadInit {
  const { kind, url, folder, title, format, meta, live } = init;
  // A recording starts waiting or recording, whatever a snapshot has made of it since.
  return { kind, url, folder, title, format, meta, ...(live ? { live: { phase: live.phase } } : {}) };
}

/** The reservation a job's order carries for `rateCheck`, in the bucket reserveYouTubeDownload counted it in. */
export function reservationOf(rateCheck: RateLimitCheck, count: number): JobReservation | undefined {
  const reservationId = rateCheck.allowed ? rateCheck.reservationId : undefined;
  const granted = rateCheck.allowed ? rateCheck.granted : undefined;
  return reservationId
    ? { id: reservationId, bucket: rateCheck.session === "guest" ? "guest" : "account", count: granted ?? count }
    : undefined;
}

/** The job a call site's runVideoDownload arguments describe. */
export function videoJob(o: {
  init: DownloadInit;
  gif?: boolean;
  binaryPath: string;
  options: VideoDownloadArgs;
  list: boolean;
  noun: "video" | "file";
  verb: "Download" | "Run";
  rateCheck: RateLimitCheck;
  cookiesFromBrowser?: string;
  count: number;
  /** A live recording (with `options.live`): how the worker finishes it, its disk floor and how long it waits. */
  live?: VideoJobSpec["live"];
}): NewJobOf<"video"> {
  const { rateCheck } = o;
  const { notifyWhenFinished } = getPreferenceValues<ExtensionPreferences>();
  return {
    kind: "video",
    init: initOf(o.init),
    binaryPath: o.binaryPath,
    options: { ...plainOptions(o.options), ...laterLogin(o.options.url, o.options.cookiesFromBrowser) },
    ...(o.gif ? { gif: true } : {}),
    list: o.list,
    noun: o.noun,
    verb: o.verb,
    // The same bucket reserveYouTubeDownload counted it in, so the settle step releases what was held.
    reservation: reservationOf(rateCheck, o.count),
    youtube: isYouTube(o.init.url)
      ? { cookiesFromBrowser: o.cookiesFromBrowser, session: rateCheck.session }
      : undefined,
    // On unless turned off; a preference Raycast has not stored yet reads as unset.
    notify: notifyWhenFinished !== false,
    ...(o.live ? { live: o.live } : {}),
  };
}

/**
 * Mark a job this command did the bookkeeping for as settled, once its history entry is `recorded`. Never throws: a
 * job left unmarked is settled again at a later start, which replaces the same entry and counts nothing twice. So is
 * one whose entry could not be saved (`recorded` is what `recordDownload` said).
 */
export async function markSettledAfter(dir: string, recorded?: Promise<boolean>): Promise<void> {
  try {
    if ((await recorded) === false) return;
    markSettled(dir);
  } catch {
    /* settled again at a later start */
  }
}
