import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { Tool, getPreferenceValues } from "@raycast/api";
import { aiLink, assertSource } from "../lib/ai-save.js";
import { resolveBrowser } from "../lib/browsers.js";
import { detectSource, mayHoldImages } from "../lib/detect.js";
import { postSource } from "../lib/filetype.js";
import { GalleryDownloadError, isLoginRequiredError } from "../lib/gallerydl.js";
import { recordDownload } from "../lib/history.js";
import { galleryLimits } from "../lib/limits.js";
import { errorSummary } from "../lib/run.js";
import { assertPublicHost } from "../lib/safe-fetch.js";
import { loadPostMedia } from "../lib/sources/post.js";
import { downloadPath, getGalleryDlPath, getIdleTimeoutMs } from "../utils.js";
import { requireDestination } from "../lib/destination.js";
import {
  AlreadyRunningError,
  PausedJobError,
  SettledElsewhereError,
  jobOf,
  runBackgroundJob,
} from "../lib/jobs/client.js";
import { alreadyToolText, pausedToolText } from "../lib/jobs/queue-view.js";
import { jobEnv, settleOnStart } from "../lib/jobs/env.js";
import { galleryJob, galleryLoginHint } from "../lib/jobs/other-jobs.js";
import { settleFailed, settledOutcome } from "../lib/jobs/settle.js";
import { markSettledAfter } from "../lib/jobs/video-job.js";
import { flushMenuBarRefresh } from "../lib/menu-bar-refresh.js";

type Input = {
  /**
   * The post or gallery whose images to download: Instagram, Reddit, Imgur, Pinterest, Flickr, Tumblr, Pixiv, DeviantArt, Bluesky, a photo post on X, TikTok or Facebook, or a whole X profile…
   */
  url: string;
};

/** The browser whose login gallery-dl uses, as the Download command does (Cookies from Browser). */
function browser() {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  return resolveBrowser(prefs.cookiesFromBrowser ?? "", prefs.cookiesFromBrowserCustom);
}

/** A download writes files the user didn't pick in a form: ask first, and say what, where and with which login. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const { maxFiles } = galleryLimits();
  const { label } = browser();
  return {
    message: "Download this link's images?",
    info: [
      { name: "Link", value: String(input.url ?? "") },
      { name: "Folder", value: downloadPath },
      { name: "Files", value: maxFiles ? `Up to ${maxFiles}` : "All of them" },
      ...(label ? [{ name: "Login", value: `Your ${label} session` }] : []),
    ],
  };
};

/**
 * Download the images of a social post or an image gallery to the user's
 * computer with gallery-dl, as the Download command does: with the same
 * per-run limit, pauses and browser login. Use it when the user asks to
 * download or save a post's pictures — to read a post, use read-link, which
 * saves nothing. Returns the folder and how many files were saved. Refuses
 * local and private network addresses.
 */
export default async function tool(input: Input) {
  try {
    return await run(input);
  } finally {
    // The download it started may have ended a moment ago: the menu bar's last refresh is launched before the tool ends.
    await flushMenuBarRefresh();
  }
}

async function run(input: Input) {
  // Downloads that finished while no command was open: recorded and counted now, without holding up this tool.
  void settleOnStart();
  const url = aiLink(input.url);
  const galleryDlPath = getGalleryDlPath();
  if (!mayHoldImages(url)) assertSource(url, "gallery");
  await assertPublicHost(url, { action: "download" });
  if (mayHoldImages(url) && fs.existsSync(galleryDlPath)) {
    // A post on X or TikTok, or a site without a list here: gallery-dl says whether it has anything to download there.
    const media = await loadPostMedia(url, { cookiesFromBrowser: browser().spec || undefined });
    assertSource(url, "gallery", postSource(detectSource(url), url, media, false));
  }

  if (!fs.existsSync(galleryDlPath)) {
    throw new Error("gallery-dl is not installed. Open The Downloader's Download command to install it.");
  }
  const login = browser();
  // Only for a site whose galleries are read with the login: a public post or page needs no working browser choice.
  if (login.warning && detectSource(url) === "gallery") throw new Error(`Cookies from Browser: ${login.warning}`);

  await requireDestination(downloadPath);
  const startedAt = Date.now();
  let files: number;
  let note: string | undefined;
  // The background job, once it started: its id names the history entry, and its folder is marked settled at the end.
  let job: { runId: string; dir: string } | undefined;
  try {
    // The worker runs it, so it finishes even when the chat is closed; Download History shows it then.
    const started = await runBackgroundJob(
      jobEnv(),
      galleryJob({
        init: { kind: "gallery", url, folder: downloadPath },
        binaryPath: galleryDlPath,
        options: {
          url,
          destination: downloadPath,
          cookiesFromBrowser: login.spec || undefined,
          ...galleryLimits(),
          idleMs: getIdleTimeoutMs(),
        },
        titles: { done: "Downloaded", failed: "Download Failed" },
        loginHint: galleryLoginHint(login.label),
      }),
      // While the job waits in the queue this simply waits; a pause ends the wait, and nothing is settled here.
      { whenPaused: "reject" },
    );
    job = { runId: started.runId, dir: started.dir };
    ({ files } = started.value);
  } catch (error) {
    if (error instanceof PausedJobError) return pausedToolText(error.reason);
    if (error instanceof AlreadyRunningError) throw new Error(alreadyToolText(error.state));
    if (error instanceof SettledElsewhereError) {
      // The other command recorded it; this one only says how it ended.
      const elsewhere = settledOutcome(error.dir);
      if (elsewhere && elsewhere.outcome.status !== "done") {
        const { title, message } = elsewhere.outcome;
        throw new Error(message ? `${title}: ${message}` : title);
      }
      throw new Error("The download finished. See it in Download History.");
    }
    job = jobOf(error);
    if (isLoginRequiredError(error)) {
      await settleFailed(error);
      throw new Error(
        login.label
          ? `This link needs a login. Sign in to the site in ${login.label}, or choose another browser under Cookies from Browser in the extension's preferences.`
          : "This link needs a login. Choose the browser you're signed in with under Cookies from Browser in the extension's preferences.",
      );
    }
    const reason = errorSummary(error instanceof Error ? error.message : String(error), 300);
    // gallery-dl fails the whole run when only some items do: what was saved is still there.
    if (!(error instanceof GalleryDownloadError) || error.files === 0) {
      await settleFailed(error);
      throw new Error(`Failed to download the images: ${reason}`);
    }
    files = error.files;
    note = `Some files failed: ${reason}`;
  }
  if (files === 0) {
    await settleFailed(job);
    throw new Error("No new files were downloaded: they may be saved already, or the link needs a login.");
  }

  // Show AI downloads in the Download History too, under the job's id: a later settle of the job replaces this entry.
  const recorded = recordDownload({
    id: job?.runId ?? randomUUID(),
    url,
    kind: "gallery",
    status: "done",
    items: files,
    folder: downloadPath,
    startedAt,
    finishedAt: Date.now(),
  });
  // Last, once the entry is in the history: until then a later start would settle the job again.
  if (job) await markSettledAfter(job.dir, recorded);
  else await recorded;

  return { folder: downloadPath, files, ...(note ? { note } : {}) };
}
