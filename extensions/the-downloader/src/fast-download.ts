import fs from "node:fs";
import path from "node:path";
import {
  BrowserExtension,
  Clipboard,
  LaunchProps,
  Toast,
  environment,
  getPreferenceValues,
  open,
  openExtensionPreferences,
  showInFinder,
  showToast,
} from "@raycast/api";
import {
  detectSource,
  galleryVideoExtractors,
  isSpotify,
  isYouTube,
  mayHoldImages,
  SPOTIFY_REFUSAL,
} from "./lib/detect.js";
import {
  allowChannelDownload,
  galleryLimits,
  liveMaxSeconds,
  liveRecordingsLimit,
  playlistMaxItems,
  playlistSleep,
} from "./lib/limits.js";
import {
  isYouTubeChannelUrl,
  isYouTubeListUrl,
  isYouTubeRateLimitError,
  listMaxItems,
  planListReservation,
  recordYouTubeRateLimitHit,
  releaseYouTubeHold,
  reserveYouTubeDownload,
  settleYouTubeReservation,
} from "./lib/rate-limit.js";
import { plural, progressMessage } from "./lib/format.js";
import { removeSpotdlLeftovers } from "./lib/removed-spotdl.js";
import { preparePlaylistArchive } from "./lib/playlist-archive.js";
import { playlistOutcome } from "./lib/playlist-outcome.js";
import { DownloaderConfig, VideoExtras, getConfig, getVideoExtras, probeLogin, ytdlpConfigUsed } from "./lib/config.js";
import { customName, forMedia } from "./lib/file-name.js";
import { destinationIssue, freeBytes } from "./lib/destination.js";
import { failureActions, openCommand } from "./lib/command-actions.js";
import { composeVideoFormat } from "./lib/video-format.js";
import { defaultPageSave, videoFormatLabel, webpageSave } from "./lib/download-parts.js";
import { LiveStreamError, fetchVideoInfo, isPlaylistProbe, outputTemplateIn, playlistTemplateIn } from "./lib/ytdlp.js";
import {
  AlreadyRunningError,
  SettledElsewhereError,
  jobOf,
  runBackgroundJob,
  runVideoJob,
  runningRecordings,
} from "./lib/jobs/client.js";
import {
  followQueue,
  interruptedToast,
  noteStop,
  paintRecordingOutcome,
  pausedToast,
  recordingOutcome,
  paintRecordingSettledElsewhere,
  recordingControls,
  removedFromQueue,
} from "./lib/jobs/job-toasts.js";
import { alreadyText } from "./lib/jobs/queue-view.js";
import {
  LIVE_TEXT,
  alreadyRecordingMessage,
  recordingParts,
  recordingSpaceIssue,
  streamFromFailure,
} from "./lib/live-form.js";
import { jobEnv, settleOnStart } from "./lib/jobs/env.js";
import { jobToast } from "./lib/jobs/job-progress.js";
import { fileJob, galleryJob, galleryLoginHint, websiteJob } from "./lib/jobs/other-jobs.js";
import { readRange } from "./lib/url-range.js";
import { finishSession, settledOutcome } from "./lib/jobs/settle.js";
import { markSettledAfter, videoJob } from "./lib/jobs/video-job.js";
import { ensureFreshTools, hintOutdatedTool } from "./lib/tool-updates.js";
import { GalleryDownloadError, isLoginRequiredError } from "./lib/gallerydl.js";
import { resolveBrowser } from "./lib/browsers.js";
import { AbortError, errorSummary } from "./lib/run.js";
import { archiveNote, imagesNote } from "./lib/page-markdown.js";
import { linkedFilesNote } from "./lib/linked-files.js";
import { isMarkdownMode, saveModeLabel, unattendedSource } from "./lib/filetype.js";
import { readSiteVideo } from "./lib/site-video.js";
import { loadPostMedia } from "./lib/sources/post.js";
import { DownloadKind, DownloadSession, DownloadSnapshot } from "./lib/download-session.js";
import { hostOf } from "./lib/kinds.js";
import { pickLink } from "./lib/url.js";
import { entryFromSnapshot, recordDownload } from "./lib/history.js";
import {
  downloadPath,
  forceIpv4,
  getDenoPath,
  getGalleryDlPath,
  getIdleTimeoutMs,
  getMonolithPath,
  getffmpegPath,
  getffprobePath,
  getytdlPath,
  isValidUrl,
  markdownPath,
  normalizeUrl,
} from "./utils.js";
import { flushMenuBarRefresh } from "./lib/menu-bar-refresh.js";

/** What a video or audio download from the preferences is called in the history. */
function formatLabelOf(config: DownloaderConfig): string {
  return videoFormatLabel({
    mediaType: config.videoMediaType,
    quality: config.videoQuality,
    container: config.videoContainer,
    audioFormat: config.audioFormat,
  });
}

/** A no-view command cannot render the Installer view, so a missing tool is
 *  handed off to the main Download command, which can. */
function handOff(tool: string, url: string): Promise<Toast> {
  return showToast({
    style: Toast.Style.Failure,
    title: `${tool} Is Not Installed`,
    message: "Open The Downloader to install it, then download again.",
    primaryAction: {
      title: "Set Up The Downloader",
      onAction: () => openCommand("index", { url }),
    },
  });
}

/** Turn a thrown value into a human-readable message. */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

/** What the failure toast shows: the error itself, not the pages of warnings a tool can print before it. */
function toastError(error: unknown): string {
  const saved =
    error instanceof GalleryDownloadError && error.files > 0
      ? `${error.files} file${error.files === 1 ? "" : "s"} saved before the failure. `
      : "";
  return saved + errorSummary(errorMessage(error));
}

/** True when the error came from the user pressing Stop on the toast. Lets the caller paint a neutral "Cancelled" instead of a red error. */
function isAbort(error: unknown): boolean {
  return error instanceof AbortError;
}

/** Make Stop the toast's first action and return the AbortSignal the runner consumes. */
function attachStop(toast: Toast, session: DownloadSession): { signal: AbortSignal } {
  const controller = new AbortController();
  toast.primaryAction = {
    title: "Stop Download",
    onAction: () => {
      // Whether it only waited in the queue, for the words its end is painted in.
      noteStop(session);
      controller.abort();
    },
  };
  return { signal: controller.signal };
}

/**
 * A job's snapshot handler for the toast and the history entry: `adoptSnapshot`, or `paint` when given, then the
 * toast kept in step with the queue (`Queued · 2 ahead`, with the link's host when it was not typed).
 */
function onJobSnapshot(
  session: DownloadSession,
  toast: Toast,
  from: string,
  paint?: (s: DownloadSnapshot) => void,
): (s: DownloadSnapshot) => void {
  const follow = followQueue(toast, from);
  return (s) => {
    if (paint) paint(s);
    else adoptSnapshot(session, toast, s, from);
    follow(s);
  };
}

/** Track a download without a view, so it lands in the Download History like the form's do. */
function track(kind: DownloadKind, url: string, format?: string, folder = downloadPath): DownloadSession {
  return new DownloadSession({ kind, url, folder, format });
}

/**
 * Record the outcome the toast now shows. Cancelled downloads are not recorded. `runId` is a background job's: its
 * entry takes that id, so settling the job again replaces it instead of adding one.
 */
function settle(
  session: DownloadSession,
  toast: Toast,
  outcome: { filePath?: string; error?: unknown; list?: { items: number; folder: string } },
  runId?: string,
) {
  if (toast.style === Toast.Style.Success) {
    session.succeed({
      filePath: outcome.filePath || undefined,
      title: toast.title,
      message: toast.message,
      ...outcome.list,
    });
    if (outcome.list?.items === 0) return;
  } else {
    session.fail({ title: toast.title, message: toast.message, cancelled: isAbort(outcome.error) });
  }
  return recordDownload(entryFromSnapshot(session.getSnapshot(), runId));
}

/**
 * `settle`, then mark the job settled. Last, once the entry is in the history: until then a later start would settle
 * the job again.
 */
async function recordAndSettle(
  session: DownloadSession,
  toast: Toast,
  outcome: Parameters<typeof settle>[2],
  job: { runId: string; dir: string } | undefined,
): Promise<void> {
  const recorded = settle(session, toast, outcome, job?.runId);
  if (job) await markSettledAfter(job.dir, recorded);
  else await recorded;
}

function paintCancelled(toast: Toast, session?: DownloadSession, error?: unknown) {
  toast.style = Toast.Style.Failure;
  // A job stopped while it only waited was taken out of the queue; nothing of it had started.
  toast.title = session && removedFromQueue(session, error) ? "Removed from Queue" : "Cancelled";
  toast.message = undefined;
  toast.primaryAction = undefined;
  toast.secondaryAction = undefined;
}

/**
 * Take a job's progress into the history entry and the toast. A field `jobToast` does not give is left as it is; a
 * new title keeps the link's host, as the first one did.
 */
function adoptSnapshot(session: DownloadSession, toast: Toast, s: DownloadSnapshot, from: string): void {
  session.adopt(s);
  const { title, message } = jobToast(s);
  if (title !== undefined) toast.title = `${title}${from}`;
  if (message !== undefined) toast.message = message;
}

/**
 * Paint a job this command does not own: one already running from another command, or one another command settled
 * first. True when `error` was one of those; the caller then records nothing and marks nothing settled.
 */
function foreignJob(error: unknown, toast: Toast, session: DownloadSession): boolean {
  if (error instanceof AlreadyRunningError) {
    // No job of this command's: the one that runs, waits or is paused records itself when it ends.
    const said = alreadyText(error.state);
    toast.style = Toast.Style.Failure;
    toast.title = said.title;
    toast.message = said.message;
    toast.primaryAction = { title: "Open Download History", onAction: () => openCommand("history") };
    toast.secondaryAction = undefined;
    session.fail({ title: said.title, cancelled: true });
    return true;
  }
  if (error instanceof SettledElsewhereError) {
    // The other command recorded it; this one only says how it ended.
    const elsewhere = settledOutcome(error.dir);
    if (paintRecordingSettledElsewhere(toast, session, elsewhere)) return true;
    const ended = elsewhere && elsewhere.outcome.status !== "done" ? elsewhere.outcome : undefined;
    toast.style = ended ? Toast.Style.Failure : Toast.Style.Success;
    toast.title = ended ? ended.title : "Download Finished";
    toast.message = ended ? ended.message : "See it in Download History.";
    toast.primaryAction = undefined;
    toast.secondaryAction = undefined;
    return true;
  }
  return false;
}

/**
 * How long Fast Download stays loaded after its last toast. A toast's actions
 * run inside the command, and Raycast for Windows unloads a no-view command as
 * soon as it returns — Open Folder or Copy Error on a finished download's toast
 * then did nothing. macOS keeps them working on its own. Long enough to open
 * the toast's actions (Ctrl+T) while it shows and pick one.
 */
const TOAST_ACTIONS_WINDOW_MS = 20_000;

/**
 * On Windows, keep the command loaded for a while when `toast` has actions.
 * A fixed wait: the toast's action getters hand back proxies for whatever
 * handler is current, so its actions can't be wrapped to end the wait early.
 */
async function keepToastActionsAlive(toast: Toast | undefined): Promise<void> {
  if (process.platform !== "win32" || !toast) return;
  if (!toast.primaryAction && !toast.secondaryAction) return;
  await new Promise((resolve) => setTimeout(resolve, TOAST_ACTIONS_WINDOW_MS));
}

export default async function FastDownload(props: LaunchProps<{ arguments: Arguments.FastDownload }>): Promise<void> {
  const toast = await download(props);
  // After the toast: a download that ended a moment after it started asked the menu bar for a refresh that would
  // otherwise be dropped with the command, leaving the item showing it as running until the menu bar's next own run.
  await Promise.all([flushMenuBarRefresh(), keepToastActionsAlive(toast)]);
}

/**
 * The link to download when none was typed: the one in the clipboard, else the
 * browser's active tab (when the Raycast browser extension is there). Only a
 * whole http(s) link counts.
 */
async function linkAtHand(): Promise<string | undefined> {
  let clipboard: string | undefined;
  try {
    clipboard = await Clipboard.readText();
  } catch {
    /* clipboard unavailable */
  }
  const copied = pickLink([clipboard]);
  if (copied) return copied;
  if (!environment.canAccess(BrowserExtension)) return undefined;
  try {
    return pickLink([(await BrowserExtension.getTabs()).find((tab) => tab.active)?.url]);
  } catch {
    return undefined;
  }
}

/** Run the download; resolves with the toast left on screen, whose actions may still be used. */
async function download(props: LaunchProps<{ arguments: Arguments.FastDownload }>): Promise<Toast | undefined> {
  // Downloads that finished while no command was open; a video download waits for it before it counts the hour.
  const settling = settleOnStart();
  try {
    return await downloadWith(props, settling);
  } finally {
    // Every way out waits for it, also the early ones: a command that ends half way through a settle leaves a fresh
    // claim that every other command skips for a minute.
    await settling;
  }
}

async function downloadWith(
  props: LaunchProps<{ arguments: Arguments.FastDownload }>,
  settling: Promise<void>,
): Promise<Toast | undefined> {
  // Spotify downloads are gone: what they kept in the support folder goes too.
  void removeSpotdlLeftovers(environment.supportPath);
  // Trimmed: a pasted link often ends with a space or a newline.
  const typed = (props.arguments.url ?? "").trim();
  const rawUrl = typed || (await linkAtHand()) || "";

  if (!rawUrl) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No Link to Download",
      message: "Type a URL, or copy a link first.",
    });
    return undefined;
  }
  if (!isValidUrl(rawUrl)) {
    await showToast({ style: Toast.Style.Failure, title: "Invalid URL", message: rawUrl });
    return undefined;
  }
  // Prefix https:// for scheme-less input before any runner sees it.
  const url = normalizeUrl(rawUrl);
  if (isSpotify(url)) {
    await showToast({ style: Toast.Style.Failure, title: SPOTIFY_REFUSAL.title, message: SPOTIFY_REFUSAL.reason });
    return undefined;
  }
  // A link that wasn't typed is named in the toast, so it's clear what is being downloaded.
  const from = typed ? "" : ` from ${hostOf(url)}`;

  const { cookiesFromBrowser, cookiesFromBrowserCustom, webpageSaveMode, markdownImages, webpageLinkedFiles } =
    getPreferenceValues<ExtensionPreferences>();
  let type = detectSource(url);
  // A numbered range is many files: nothing of it is downloaded unseen. Download Links lists them to pick from.
  const range = readRange(url);
  if (range.kind === "refused") {
    await showToast({ style: Toast.Style.Failure, title: "Can't Download This Link", message: range.reason });
    return undefined;
  }
  if (range.kind === "range") {
    await openCommand("download-links", { text: url });
    return undefined;
  }
  // A post can be photos or a video, and a site this extension has no list of can be a gallery or a video's: the tools
  // are asked, so that a photo post isn't handed to yt-dlp, nor a picture's or a video's page saved as a page.
  let siteVideo = false;
  const known = type;
  if (mayHoldImages(url)) {
    const checking = new AbortController();
    const toast = await showToast({ style: Toast.Style.Animated, title: `Checking the Link${from}` });
    toast.primaryAction = { title: "Stop Download", onAction: () => checking.abort() };
    const { spec } = resolveBrowser(cookiesFromBrowser, cookiesFromBrowserCustom);
    const deno = getDenoPath();
    // Both are waited for, also when a stop ends them; each answers nothing when it can't tell, and only a stop throws.
    const [media, video] = await Promise.allSettled([
      loadPostMedia(url, { cookiesFromBrowser: spec || undefined, signal: checking.signal }),
      [getffmpegPath(), getffprobePath()].every((tool) => fs.existsSync(tool)) &&
        readSiteVideo(getytdlPath(), url, {
          signal: checking.signal,
          forceIpv4,
          denoPath: fs.existsSync(deno) ? deno : undefined,
          useConfig: ytdlpConfigUsed(),
          loginIfRefused: probeLogin(url).loginIfRefused,
        }),
    ]);
    toast.primaryAction = undefined;
    if (checking.signal.aborted) {
      toast.style = Toast.Style.Failure;
      toast.title = "Cancelled";
      return toast;
    }
    type = unattendedSource(
      type,
      url,
      media.status === "fulfilled" ? media.value : undefined,
      video.status === "fulfilled" && video.value,
    );
    siteVideo = type === "video" && known === "webpage";
  }
  const savingNote = type === "webpage" && isMarkdownMode(webpageSaveMode);
  const issue = await destinationIssue(savingNote ? markdownPath : downloadPath, undefined, savingNote);
  if (issue)
    return showToast({
      style: Toast.Style.Failure,
      title: "Check Download Folder",
      message: issue,
      primaryAction: { title: "Open Extension Preferences", onAction: openExtensionPreferences },
    });

  if (type === "gallery") {
    const galleryDlPath = getGalleryDlPath();
    if (!fs.existsSync(galleryDlPath)) return handOff("gallery-dl", url);
    await ensureFreshTools(["gallery-dl"]);

    const browser = resolveBrowser(cookiesFromBrowser, cookiesFromBrowserCustom);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Downloading Gallery${from}`,
      message: "0 files",
    });

    // A post or a page that turned out to hold images is read without a login, so it needs no working browser choice.
    if (browser.warning && known === "gallery") {
      toast.style = Toast.Style.Failure;
      toast.title = "Cookies from Browser";
      toast.message = browser.warning;
      toast.primaryAction = { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() };
      return toast;
    }

    const session = track("gallery", url);
    const { signal } = attachStop(toast, session);
    let outcome: { error?: unknown } = {};
    // The background job, once it started: its id names the history entry, and its folder is marked settled at the end.
    let job: { runId: string; dir: string } | undefined;
    await settling;
    try {
      // The worker runs it, so it goes on after Raycast closes: only Stop Download ends it.
      const started = await runBackgroundJob(
        jobEnv(),
        galleryJob({
          init: session.getSnapshot(),
          binaryPath: galleryDlPath,
          options: {
            url,
            destination: downloadPath,
            cookiesFromBrowser: browser.spec || undefined,
            ...galleryLimits(),
            idleMs: getIdleTimeoutMs(),
          },
          titles: { done: "Downloaded", failed: "Download Failed" },
          loginHint: galleryLoginHint(browser.label),
        }),
        // A pause ends this command's wait: the download is resumed and settled from Download History.
        { stopSignal: signal, onSnapshot: onJobSnapshot(session, toast, from), whenPaused: "reject" },
      );
      job = { runId: started.runId, dir: started.dir };
      const { files } = started.value;
      if (files === 0) {
        toast.style = Toast.Style.Failure;
        toast.title = "Nothing downloaded";
        toast.message = "gallery-dl found no new files — they may already exist, or the gallery needs a login.";
        toast.primaryAction = { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() };
        toast.secondaryAction = undefined;
      } else {
        toast.style = Toast.Style.Success;
        toast.title = "Downloaded";
        toast.message = `${files} files`;
        toast.primaryAction = { title: "Open Folder", onAction: () => open(downloadPath) };
        toast.secondaryAction = undefined;
      }
    } catch (error) {
      // Paused: nothing is recorded and nothing settled; the job ends after a resume, and is settled then.
      if (pausedToast(toast, error)) return toast;
      if (foreignJob(error, toast, session)) return toast;
      outcome = { error };
      // `job` is set already when painting the success threw after the job had finished.
      job = jobOf(error) ?? job;
      if (!interruptedToast(toast, error)) {
        if (isAbort(error)) {
          paintCancelled(toast, session, error);
        } else if (isLoginRequiredError(error)) {
          toast.style = Toast.Style.Failure;
          toast.title = "Login Required";
          toast.message = galleryLoginHint(browser.label);
          toast.primaryAction = { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() };
          toast.secondaryAction = undefined;
        } else {
          toast.style = Toast.Style.Failure;
          toast.title = "Download Failed";
          toast.message = toastError(error);
          if (failureActions(toast, errorMessage(error))) await hintOutdatedTool(toast, "gallery-dl");
        }
      }
    }
    await recordAndSettle(session, toast, outcome, job);
    return toast;
  }

  if (type === "webpage") {
    // The Markdown mode reads the page itself; only the HTML modes need monolith.
    const markdown = isMarkdownMode(webpageSaveMode);
    const monolithPath = getMonolithPath();
    if (!markdown) {
      if (!fs.existsSync(monolithPath)) return handOff("monolith", url);
      await ensureFreshTools(["monolith"]);
    }

    const toast = await showToast({ style: Toast.Style.Animated, title: `Saving Webpage${from}` });
    // Markdown notes go to their own folder when one is set (Webpage: Markdown Folder).
    const folder = markdown ? markdownPath : downloadPath;
    const session = track("website", url, saveModeLabel(webpageSaveMode), folder);
    const { signal } = attachStop(toast, session);
    let outcome: { filePath?: string; error?: unknown } = {};
    let job: { runId: string; dir: string } | undefined;
    await settling;
    try {
      const started = await runBackgroundJob(
        jobEnv(),
        websiteJob({
          init: session.getSnapshot(),
          save: webpageSave({
            mode: webpageSaveMode,
            markdownImages: !!markdownImages,
            monolithPath,
            idleMs: getIdleTimeoutMs(),
          }),
          // With Webpage: Linked Files on, every file the page links to on its own site goes beside it.
          linked: webpageLinkedFiles ? {} : undefined,
          titles: { done: "Saved", failed: "Save Failed" },
        }),
        // A page can only be paused while it waits; that ends this command's wait as well.
        { stopSignal: signal, onSnapshot: onJobSnapshot(session, toast, from), whenPaused: "reject" },
      );
      job = { runId: started.runId, dir: started.dir };
      const saved = started.value;
      const { filePath } = saved;
      outcome = { filePath };
      toast.style = Toast.Style.Success;
      toast.title = "Saved";
      // A page the site wouldn't show was read from the Internet Archive: say so.
      toast.message = [
        path.basename(filePath),
        imagesNote(saved.images),
        linkedFilesNote(saved.linked),
        archiveNote(saved.archive),
      ]
        .filter(Boolean)
        .join(" · ");
      toast.primaryAction = { title: "Open Folder", onAction: () => showInFinder(filePath) };
      toast.secondaryAction = undefined;
    } catch (error) {
      if (pausedToast(toast, error)) return toast;
      if (foreignJob(error, toast, session)) return toast;
      outcome = { error };
      // `job` is set already when painting the success threw after the job had finished.
      job = jobOf(error) ?? job;
      if (!interruptedToast(toast, error)) {
        if (isAbort(error)) {
          paintCancelled(toast, session, error);
        } else {
          toast.style = Toast.Style.Failure;
          toast.title = "Save Failed";
          toast.message = toastError(error);
          if (failureActions(toast, errorMessage(error)) && !markdown) await hintOutdatedTool(toast, "monolith");
        }
      }
    }
    await recordAndSettle(session, toast, outcome, job);
    return toast;
  }

  if (type === "file") {
    // The extension downloads it itself: no tool is needed.
    const toast = await showToast({ style: Toast.Style.Animated, title: `Downloading File${from}` });
    const session = track("file", url);
    const { signal } = attachStop(toast, session);
    let outcome: { filePath?: string; error?: unknown } = {};
    let job: { runId: string; dir: string } | undefined;
    await settling;
    try {
      const started = await runBackgroundJob(
        jobEnv(),
        fileJob({
          init: session.getSnapshot(),
          titles: { done: "File Downloaded", failed: "Download Failed" },
          // A link that ends in a file's extension may be a page about the file: it is then saved as Fast Download
          // saved it before files were taken. No tool is checked up front; a missing monolith fails that save alone.
          page: defaultPageSave({
            mode: webpageSaveMode,
            markdownImages: !!markdownImages,
            linkedFiles: !!webpageLinkedFiles,
            monolithPath: getMonolithPath(),
            idleMs: getIdleTimeoutMs(),
            folder: downloadPath,
            markdownFolder: markdownPath,
          }),
        }),
        // A pause, the person's or one after a lost connection, ends this command's wait: Download History resumes it.
        { stopSignal: signal, onSnapshot: onJobSnapshot(session, toast, from), whenPaused: "reject" },
      );
      job = { runId: started.runId, dir: started.dir };
      const { filePath, page } = started.value;
      outcome = { filePath };
      toast.style = Toast.Style.Success;
      toast.title = page ? "Saved" : "File Downloaded";
      toast.message = page
        ? [path.basename(filePath), imagesNote(page.images), linkedFilesNote(page.linked), archiveNote(page.archive)]
            .filter(Boolean)
            .join(" · ")
        : path.basename(filePath);
      // Shown, not opened: the file may be a program or an installer.
      toast.primaryAction = { title: "Open Folder", onAction: () => showInFinder(filePath) };
      toast.secondaryAction = undefined;
    } catch (error) {
      if (pausedToast(toast, error)) return toast;
      if (foreignJob(error, toast, session)) return toast;
      outcome = { error };
      job = jobOf(error) ?? job;
      if (!interruptedToast(toast, error)) {
        if (isAbort(error)) {
          paintCancelled(toast, session, error);
        } else {
          toast.style = Toast.Style.Failure;
          toast.title = "Download Failed";
          toast.message = toastError(error);
          failureActions(toast, errorMessage(error));
          // No tool downloaded it: Check Tools has nothing to say about it.
          if (toast.secondaryAction?.title === "Check Tools") toast.secondaryAction = undefined;
        }
      }
    }
    await recordAndSettle(session, toast, outcome, job);
    return toast;
  }

  // video — the default route (detectSource routes unknown hosts to "webpage", handled above)
  const ytdlPath = getytdlPath();
  const ffmpegPath = getffmpegPath();
  const ffprobePath = getffprobePath();
  // Deno is optional: yt-dlp only needs a JS runtime for some extractors
  // (e.g. YouTube), so a missing Deno must not block sites that work without it.
  const denoPath = getDenoPath();
  const deno = fs.existsSync(denoPath) ? denoPath : undefined;
  if (!fs.existsSync(ytdlPath)) return handOff("yt-dlp", url);
  if (!fs.existsSync(ffmpegPath)) return handOff("ffmpeg", url);
  if (!fs.existsSync(ffprobePath)) return handOff("ffprobe", url);
  if (!deno && isYouTube(url)) return handOff("Deno", url);

  // Outdated tools are the usual cause of failed downloads (yt-dlp's HTTP 403s):
  // offer to update before starting. Declining (or a failed update) just carries
  // on with the download — the same check guards the other routes above.
  await ensureFreshTools(["yt-dlp", "ffmpeg", "ffprobe", "deno"]);

  const config = getConfig();
  const format = composeVideoFormat({
    mediaType: config.videoMediaType,
    quality: config.videoQuality,
    container: config.videoContainer,
    audioFormat: config.audioFormat,
  });
  const extras = getVideoExtras(url);
  if (extras.cookieWarning) {
    return showToast({
      style: Toast.Style.Failure,
      title: "Cookies from Browser",
      message: extras.cookieWarning,
      primaryAction: { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() },
    });
  }
  if (!allowChannelDownload() && isYouTubeChannelUrl(url)) {
    return showToast({
      style: Toast.Style.Failure,
      title: "A Whole Channel",
      message: "It is downloaded step by step in Followed Channels.",
      primaryAction: {
        title: "Download the Whole Channel…",
        onAction: () => openCommand("following", { url, whole: true }),
      },
    });
  }
  let knownList = isYouTubeListUrl(url);
  const listCap = playlistMaxItems(config.videoMediaType === "audio" ? "audio" : "video");
  // A list takes its per-run limit, or what is left of the hourly YouTube limit when that is less.
  const plan = knownList ? planListReservation({ picked: 0, cap: listCap }) : { count: 1 };
  await settling;
  const rateCheck = await reserveYouTubeDownload({ url, cookiesFromBrowser: extras.cookiesFromBrowser, ...plan });
  if (!rateCheck.allowed) {
    return showToast({ style: Toast.Style.Failure, title: rateCheck.title, message: rateCheck.message });
  }
  const maxItems = knownList ? listMaxItems(listCap, rateCheck.granted) : listCap;

  const noun = config.videoMediaType === "audio" ? "file" : "video";
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `${knownList ? "Downloading Playlist" : "Downloading Video"}${from}`,
    message: "0%",
  });
  const session = track(config.videoMediaType === "audio" ? "audio" : "video", url, formatLabelOf(config));
  const { signal } = attachStop(toast, session);
  let outcome: Parameters<typeof settle>[2] = {};
  let savedCount = 0;
  // The background job, once it started: its id names the history entry, and its folder is marked settled at the end.
  let job: { runId: string; dir: string } | undefined;
  // Another command settled the job first: it recorded the download and counted it, so this one does neither.
  let settledElsewhere = false;
  // A job of the same download was running already: nothing of this one's to record.
  let alreadyRunning = false;
  // The person paused the job: it is resumed from Download History and settled when it ends, reservation and all.
  let paused = false;
  // The link is a stream, live or not started yet: yt-dlp skipped it, so it is recorded instead (below).
  let stream: "live" | "upcoming" | undefined;
  const kind = config.videoMediaType === "audio" ? "audio" : "video";
  // A video of an unlisted site was read already, and is one.
  let checkingPlaylist = !isYouTube(url) && !siteVideo && !!listCap;
  try {
    if (checkingPlaylist) {
      toast.title = `Checking Playlist Limit${from}`;
      toast.message = "Reading video details…";
      const metadata = await fetchVideoInfo(ytdlPath, url, extras.forceIpv4, deno, {
        signal,
        timeoutMs: getIdleTimeoutMs(),
        cookiesFromBrowser: extras.cookiesFromBrowser,
        loginIfRefused: extras.loginIfRefused,
        extractors: galleryVideoExtractors(url),
        useConfig: extras.useConfig,
      });
      knownList = isPlaylistProbe(metadata);
      checkingPlaylist = false;
      toast.title = `${knownList ? "Downloading Playlist" : "Downloading Video"}${from}`;
      toast.message = "0%";
    }
    const archive = knownList
      ? preparePlaylistArchive({ supportPath: environment.supportPath, url, kind, folder: downloadPath })
      : undefined;
    // The worker runs it, so it goes on after Raycast closes: only Stop Download ends it.
    const started = await runVideoJob(
      jobEnv(),
      videoJob({
        init: session.getSnapshot(),
        binaryPath: ytdlPath,
        options: {
          url,
          format,
          outputTemplate: knownList
            ? playlistTemplateIn(downloadPath, forMedia(extras.fileName, kind === "audio"))
            : outputTemplateIn(downloadPath, forMedia(extras.fileName, kind === "audio")),
          customName: customName(extras.fileName),
          ffmpegPath,
          denoPath: deno,
          idleMs: getIdleTimeoutMs(),
          cookiesFromBrowser: extras.cookiesFromBrowser,
          embedMetadata: extras.embedMetadata,
          sponsorCut: extras.sponsorCut,
          forceIpv4: extras.forceIpv4,
          useConfig: extras.useConfig,
          playlist: knownList || maxItems ? { maxItems } : undefined,
          downloadArchive: archive,
          extractors: galleryVideoExtractors(url),
          knownSitesOnly: siteVideo,
          // The pauses also come before a single video, so only where the link says it is a list.
          sleep: knownList ? playlistSleep() : undefined,
        },
        list: knownList,
        noun,
        verb: "Run",
        rateCheck,
        cookiesFromBrowser: extras.cookiesFromBrowser,
        count: plan.count,
      }),
      {
        stopSignal: signal,
        onSnapshot: onJobSnapshot(session, toast, from, (s) => {
          session.adopt(s);
          toast.message = progressMessage(s) || toast.message;
        }),
        whenPaused: "reject",
      },
    );
    job = { runId: started.runId, dir: started.dir };
    savedCount = started.savedCount;
    const { filePath, files, total, failure, alreadySaved = 0, blocked, more } = started.result;
    savedCount = Math.max(savedCount, files.length || (filePath ? 1 : 0));
    const wasList = knownList || files.length > 1 || (total ?? 0) > 1;
    // One video whose file is there although yt-dlp failed after it: a failed download, as before the cap.
    if (failure && !wasList) throw new Error(failure);
    const folders = new Set(files.map((file) => path.dirname(file)));
    const listFolder = folders.size === 1 ? path.dirname(files[0]) : downloadPath;
    // YouTube cutting a playlist short by rate-limiting starts the cooldown.
    const notice =
      failure && isYouTube(url) && isYouTubeRateLimitError(failure)
        ? await recordYouTubeRateLimitHit({ url, cookiesFromBrowser: extras.cookiesFromBrowser, error: failure })
        : undefined;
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
        verb: "Run",
        more,
      });
      outcome = result.ok
        ? { list: { items: files.length, folder: listFolder } }
        : { error: new Error(failure ?? result.message) };
      toast.style = result.ok ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = result.title;
      toast.message = result.message;
      toast.primaryAction =
        files.length > 0 || alreadySaved > 0 ? { title: "Open Folder", onAction: () => open(listFolder) } : undefined;
      toast.secondaryAction = failure ? { title: "Copy Error", onAction: () => Clipboard.copy(failure) } : undefined;
    } else {
      outcome = { filePath };
      toast.style = Toast.Style.Success;
      toast.title = "Downloaded";
      toast.message = filePath ? path.basename(filePath) : "Video";
      toast.primaryAction = {
        title: "Open Folder",
        onAction: () => (filePath ? showInFinder(filePath) : open(downloadPath)),
      };
      if (filePath) {
        toast.secondaryAction = { title: "Copy to Clipboard", onAction: () => Clipboard.copy({ file: filePath }) };
      } else {
        toast.secondaryAction = undefined;
      }
    }
  } catch (error) {
    outcome = { error };
    // Paused: its job is not this command's to record, count or settle any more (see `paused` below).
    paused = pausedToast(toast, error);
    // A job's failure says which job it was and what it saved; a failure thrown above after the job ended does not.
    const { runId, dir, savedCount: saved } = error as { runId?: string; dir?: string; savedCount?: number };
    if (!(error instanceof AlreadyRunningError) && runId && dir) job = { runId, dir };
    if (!(error instanceof AlreadyRunningError)) savedCount = saved ?? savedCount;
    // Fast Download reads no details first, so a stream shows only as the video it couldn't be. A list skips it.
    stream = knownList || paused ? undefined : streamFromFailure(error);
    if (paused) {
      /* painted above */
    } else if (stream) {
      /* recorded below, once this attempt has given its hour back */
    } else if (foreignJob(error, toast, session)) {
      alreadyRunning = error instanceof AlreadyRunningError;
      settledElsewhere = error instanceof SettledElsewhereError;
    } else if (!interruptedToast(toast, error)) {
      if (isAbort(error)) {
        paintCancelled(toast, session, error);
        // A stopped playlist keeps what it saved: say so, and how to get the rest.
        if (knownList && savedCount > 0) {
          toast.message = `${plural(savedCount, noun)} saved. Run it again for the rest: saved ones are skipped.`;
        }
      } else if (isYouTube(url) && isYouTubeRateLimitError(error)) {
        const notice = await recordYouTubeRateLimitHit({ url, cookiesFromBrowser: extras.cookiesFromBrowser, error });
        toast.style = Toast.Style.Failure;
        toast.title = notice?.title ?? "YouTube Rate Limit";
        toast.message = notice?.message ?? toastError(error);
        toast.primaryAction = { title: "Copy Error", onAction: () => Clipboard.copy(errorMessage(error)) };
        toast.secondaryAction = undefined;
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = "Download Failed";
        toast.message = toastError(error);
        if (failureActions(toast, errorMessage(error)) && !(error instanceof LiveStreamError)) {
          if (checkingPlaylist) {
            toast.title = "Couldn't Check Playlist Limit";
            toast.message = "Couldn't read video details. Nothing downloaded. Retry in Download.";
            toast.secondaryAction = { title: "Copy Error", onAction: () => Clipboard.copy(errorMessage(error)) };
            toast.primaryAction = { title: "Retry in Download", onAction: () => openCommand("index", { url }) };
          } else {
            await hintOutdatedTool(toast, "yt-dlp");
          }
        }
      }
    }
  } finally {
    if (paused) {
      // Counted once, at the job's real end, by whichever command settles it then: here it is only let go of.
      releaseYouTubeHold(rateCheck.reservationId);
    } else if (!settledElsewhere) {
      await settleYouTubeReservation({ reservationId: rateCheck.reservationId, actualCount: savedCount });
    }
  }
  // Nothing recorded and the job's folder not marked settled: the settle after its resumed run does both.
  if (paused) return toast;
  if (stream) {
    // The attempt that found the stream saved nothing and is not listed: its job only needs letting go.
    if (job) await markSettledAfter(job.dir);
    return recordStream({ url, from, status: stream, toast, config, extras, ytdlPath, ffmpegPath, deno });
  }
  if (alreadyRunning || settledElsewhere) return toast;
  // Settled last, once the entry is in the history: until then a later start would settle the job again.
  await recordAndSettle(session, toast, outcome, job);
  return toast;
}

/**
 * Record a stream Fast Download was given: from now (never from the start, which is the form's choice to make), or
 * once it starts. The worker runs it, so it goes on after the command ends; Stop and Save on the toast keeps it, and
 * Download History can stop it later. Resolves with the toast, once the recording ended.
 */
async function recordStream(o: {
  url: string;
  from: string;
  status: "live" | "upcoming";
  toast: Toast;
  config: DownloaderConfig;
  extras: VideoExtras;
  ytdlPath: string;
  ffmpegPath: string;
  deno?: string;
}): Promise<Toast> {
  const { url, from, status, toast, config, extras } = o;
  const fail = (title: string, message: string, primaryAction?: Toast.ActionOptions) => {
    toast.style = Toast.Style.Failure;
    toast.title = title;
    toast.message = message;
    toast.primaryAction = primaryAction;
    toast.secondaryAction = undefined;
    return toast;
  };
  // A wait counts as a recording; one being saved doesn't (it no longer records).
  const limit = liveRecordingsLimit();
  if (limit !== undefined && (await runningRecordings(jobEnv())).length >= limit) {
    return fail(LIVE_TEXT.alreadyRecording, alreadyRecordingMessage(limit), {
      title: "Open Download History",
      onAction: () => openCommand("history"),
    });
  }
  // A recording grows for hours: it needs room to start with (the worker saves it below the same floor).
  const spaceIssue = recordingSpaceIssue(await freeBytes(downloadPath));
  if (spaceIssue) {
    return fail("Check Download Folder", spaceIssue, {
      title: "Open Extension Preferences",
      onAction: openExtensionPreferences,
    });
  }
  // A recording, or a wait for one, is one download of the hour, reserved and held as a video's is.
  const rateCheck = await reserveYouTubeDownload({ url, cookiesFromBrowser: extras.cookiesFromBrowser, count: 1 });
  if (!rateCheck.allowed) return fail(rateCheck.title, rateCheck.message);

  const audio = config.videoMediaType === "audio";
  const parts = recordingParts({
    url,
    folder: downloadPath,
    status,
    audio,
    container: config.videoContainer,
    audioFormat: config.audioFormat,
    maxSeconds: liveMaxSeconds(),
    ffmpegPath: o.ffmpegPath,
    startedAt: new Date(),
    fileName: forMedia(extras.fileName, audio),
  });
  const session = new DownloadSession({
    kind: audio ? "audio" : "video",
    url,
    folder: downloadPath,
    format: formatLabelOf(config),
    live: { phase: parts.phase },
  });
  toast.style = Toast.Style.Animated;
  toast.title = `${status === "upcoming" ? LIVE_TEXT.waitingToast : LIVE_TEXT.recordingToast}${from}`;
  toast.message = undefined;
  const stops = recordingControls({
    toast,
    phase: parts.phase,
    snapshot: session.getSnapshot,
    adopt: (s) => adoptSnapshot(session, toast, s, from),
  });

  let job: { runId: string; dir: string } | undefined;
  let savedCount = 0;
  let recorded: Promise<boolean> | undefined;
  let settledElsewhere = false;
  let failure: unknown;
  try {
    try {
      const started = await runVideoJob(
        jobEnv(),
        videoJob({
          init: session.getSnapshot(),
          binaryPath: o.ytdlPath,
          options: {
            url,
            format: composeVideoFormat({
              mediaType: config.videoMediaType,
              quality: config.videoQuality,
              container: config.videoContainer,
              audioFormat: config.audioFormat,
            }),
            outputTemplate: parts.outputTemplate,
            ffmpegPath: o.ffmpegPath,
            denoPath: o.deno,
            idleMs: getIdleTimeoutMs(),
            cookiesFromBrowser: extras.cookiesFromBrowser,
            forceIpv4: extras.forceIpv4,
            useConfig: extras.useConfig,
            extractors: galleryVideoExtractors(url),
            live: parts.live,
          },
          live: parts.spec,
          list: false,
          noun: audio ? "file" : "video",
          verb: "Run",
          rateCheck,
          cookiesFromBrowser: extras.cookiesFromBrowser,
          count: 1,
        }),
        {
          stopSignal: stops.cancel,
          finishSignal: stops.finish,
          onSnapshot: stops.onSnapshot,
        },
      );
      job = { runId: started.runId, dir: started.dir };
      savedCount = Math.max(started.savedCount, started.result.filePath ? 1 : 0);
    } catch (error) {
      if (foreignJob(error, toast, session)) {
        // Another command settled it, so it also counted it against the hour: this one does not.
        settledElsewhere = error instanceof SettledElsewhereError;
        return toast;
      }
      job = jobOf(error);
      savedCount = (error as { savedCount?: number }).savedCount ?? 0;
      failure = error;
    }
    const ended = job ? await recordingOutcome(job.dir, extras.cookiesFromBrowser) : undefined;
    if (ended) {
      // Against the hour as the settle step counts it: a recording that began counts, a wait that never did not.
      savedCount = ended.counted;
      paintRecordingOutcome(toast, ended.outcome, downloadPath);
      finishSession(session, ended.outcome, ended.finishedAt);
      recorded = recordDownload(entryFromSnapshot(session.getSnapshot(), job?.runId));
      await recorded;
    } else if (!interruptedToast(toast, failure)) {
      // Nothing the job wrote to read: it never started, or its result is gone. The error says what happened.
      if (isAbort(failure)) paintCancelled(toast);
      else
        fail("Recording Failed", toastError(failure), {
          title: "Copy Error",
          onAction: () => Clipboard.copy(errorMessage(failure)),
        });
      recorded = settle(session, toast, { error: failure }, job?.runId);
      await recorded;
    }
  } finally {
    if (!settledElsewhere) {
      await settleYouTubeReservation({ reservationId: rateCheck.reservationId, actualCount: savedCount });
    }
    // Last, once the entry is in the history: until then a later start would settle the job again.
    if (job && !settledElsewhere) await markSettledAfter(job.dir, recorded);
  }
  return toast;
}
