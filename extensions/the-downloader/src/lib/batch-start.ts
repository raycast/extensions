import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { Toast, environment, getPreferenceValues, openExtensionPreferences, showToast } from "@raycast/api";
import { type BatchLink, batchCapText } from "./batch.js";
import { resolveBrowser } from "./browsers.js";
import { openCommand } from "./command-actions.js";
import { getConfig, getVideoExtras } from "./config.js";
import { destinationIssue } from "./destination.js";
import { plural } from "./format.js";
import { batchMaxLinks, galleryLimits, limitsEnabled, playlistSleep } from "./limits.js";
import { preparePlaylistArchive } from "./playlist-archive.js";
import { releaseYouTubeHold, reserveYouTubeDownload, settleYouTubeReservation } from "./rate-limit.js";
import { ensureFreshTools } from "./tool-updates.js";
import {
  BatchSettings,
  MediaChoice,
  batchJob,
  batchSummary,
  batchTag,
  foldersFor,
  freshToolsFor,
  queueBatch,
  toolsNeeded,
} from "./jobs/batch-jobs.js";
import { closeBatch, notifyBatchIfDone, openBatch } from "./jobs/batch-notify.js";
import { startJob } from "./jobs/client.js";
import { jobEnv } from "./jobs/env.js";
import { notify } from "../worker/notify.js";
import {
  downloadPath,
  getDenoPath,
  getGalleryDlPath,
  getIdleTimeoutMs,
  getMonolithPath,
  getffmpegPath,
  getffprobePath,
  getytdlPath,
  markdownPath,
} from "../utils.js";

/** The preferences a batch's jobs are built from, read once as it starts. */
export function readBatchSettings(): BatchSettings {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const deno = getDenoPath();
  return {
    folder: downloadPath,
    markdownFolder: markdownPath,
    config: getConfig(),
    webpage: { markdownImages: !!prefs.markdownImages, linkedFiles: !!prefs.webpageLinkedFiles },
    tools: {
      ytdlp: getytdlPath(),
      ffmpeg: getffmpegPath(),
      ffprobe: getffprobePath(),
      // Optional: yt-dlp needs it only for YouTube (see `toolsNeeded`).
      deno: fs.existsSync(deno) ? deno : undefined,
      galleryDl: getGalleryDlPath(),
      monolith: getMonolithPath(),
    },
    idleMs: getIdleTimeoutMs(),
    extrasOf: (url) => getVideoExtras(url),
    galleryBrowser: resolveBrowser(prefs.cookiesFromBrowser, prefs.cookiesFromBrowserCustom),
    limits: limitsEnabled(),
    sleep: playlistSleep(),
    gallery: galleryLimits(),
    archiveFor: (url, kind) =>
      preparePlaylistArchive({ supportPath: environment.supportPath, url, kind, folder: downloadPath }),
    // On unless turned off; a preference Raycast has not stored yet reads as unset.
    notify: prefs.notifyWhenFinished !== false,
  };
}

async function refuse(title: string, message: string, primaryAction?: Toast.ActionOptions): Promise<false> {
  await showToast({ style: Toast.Style.Failure, title, message, primaryAction });
  return false;
}

/**
 * Queue `links` (picked, in their order) as one batch. Before anything is queued the batch is checked as a whole, as
 * Fast Download checks one link: the tools each kind of link needs (a missing one sends to Download, which installs
 * it), the browser for logins, every folder used, and the offer to update outdated tools. Then each link is queued
 * (see `queueBatch`) and one toast says how it went. True when at least one link was queued. `settling` is the
 * command's settle at start: the hour's YouTube count includes what it settles.
 */
export async function startBatch(links: BatchLink[], media: MediaChoice, settling: Promise<void>): Promise<boolean> {
  // Limits: Links per Batch holds here, whatever the view passes: more links than it allows and none is queued.
  const cap = batchMaxLinks();
  if (cap !== undefined && links.length > cap) return refuse("Too Many Links", batchCapText(cap));
  const settings = readBatchSettings();

  const missing = toolsNeeded(links, settings, media).find((tool) => !tool.path || !fs.existsSync(tool.path));
  if (missing) {
    return refuse(`${missing.name} Is Not Installed`, "Open The Downloader to install it, then download again.", {
      title: "Set Up The Downloader",
      onAction: () => openCommand("index"),
    });
  }
  const preferencesAction = { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() };
  const cookieWarning =
    (links.some((link) => link.type === "gallery") ? settings.galleryBrowser.warning : undefined) ??
    links
      .filter((link) => link.type === "video")
      .map((link) => settings.extrasOf(link.url).cookieWarning)
      .find(Boolean);
  if (cookieWarning) return refuse("Cookies from Browser", cookieWarning, preferencesAction);
  for (const { folder, allowNew } of foldersFor(links, settings, media)) {
    const issue = await destinationIssue(folder, undefined, allowNew);
    if (issue) return refuse("Check Download Folder", issue, preferencesAction);
  }
  // Outdated tools are the usual cause of failed downloads: offered once for the whole batch, before any job exists.
  await ensureFreshTools(freshToolsFor(links, settings, media));
  const toast = await showToast({ style: Toast.Style.Animated, title: `Queueing ${plural(links.length, "link")}` });
  await settling;

  const env = jobEnv();
  const id = randomUUID();
  // Until every link is queued, no job of the batch posts its notification: the last one may not exist yet.
  if (settings.notify) openBatch(env.jobsRoot, id);
  let queued = 0;
  try {
    const report = await queueBatch(links, {
      build: (link, rateCheck) =>
        batchJob({
          link,
          settings,
          media,
          rateCheck,
          tag: batchTag({ id, size: links.length, site: link.site, settings }),
        }),
      reserve: (link) =>
        reserveYouTubeDownload({
          url: link.url,
          cookiesFromBrowser: settings.extrasOf(link.url).cookiesFromBrowser,
          count: 1,
        }),
      start: (job) => startJob(env, job),
      giveBack: (reservationId) => settleYouTubeReservation({ reservationId, actualCount: 0 }),
      // Nobody here watches the job: its reservation is renewed and settled from its job.json by the settle step.
      letGo: (reservationId) => releaseYouTubeHold(reservationId),
      cap,
      // The `open` mark is kept fresh link by link, so that one this command left when it was closed half way goes
      // stale soon (BATCH_OPEN_STALE_MS) and the batch's notification is not held back for long.
      onLink: () => {
        if (settings.notify) openBatch(env.jobsRoot, id);
      },
    });
    queued = report.queued;
    const said = batchSummary(report);
    toast.style = queued > 0 ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = said.title;
    toast.message = said.message;
    toast.primaryAction = undefined;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Nothing Queued";
    toast.message = error instanceof Error ? error.message : String(error);
  } finally {
    if (settings.notify) {
      closeBatch(env.jobsRoot, id, queued > 0);
      // Every job of it may have ended while the rest were queued; none of them could post it then.
      if (queued > 0) void notifyBatchIfDone(env.jobsRoot, id, notify).catch(() => undefined);
    }
  }
  return queued > 0;
}
