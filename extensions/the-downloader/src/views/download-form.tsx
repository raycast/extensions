import { useEffect, useMemo, useRef, useState } from "react";
import fs from "node:fs";
import path from "node:path";
import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Icon,
  Keyboard,
  Toast,
  confirmAlert,
  environment,
  getPreferenceValues,
  open,
  openExtensionPreferences,
  showHUD,
  showInFinder,
  showToast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Video } from "../types.js";
import {
  detectSource,
  galleryVideoExtractors,
  isGallerySiteVideo,
  mayHoldImages,
  isSpotify,
  isYouTube,
  SPOTIFY_REFUSAL,
} from "../lib/detect.js";
import {
  Filetype,
  LinkProbe,
  chooseFiletype,
  defaultFiletype,
  filetypeGuidance,
  hasCaptions,
  installedAlternatives,
  isMarkdownMode,
  isSingleVideo,
  probedDefaultFiletype,
  postSource,
  postStatus,
  probedFiletypes,
  probesWithYtdlp,
  requiredTools,
  resolveTool,
  saveModeLabel,
  supportedFiletypes,
} from "../lib/filetype.js";
import { composeVideoFormat, videoCodecs } from "../lib/video-format.js";
import {
  LiveStreamError,
  PlaylistInfo,
  suffixedTemplateIn,
  fetchMediaUrls,
  fetchPlaylist,
  fetchVideoOrUpcomingInfo,
  isLiveStream,
  isPlaylistProbe,
  outputTemplateIn,
  playlistTemplateIn,
} from "../lib/ytdlp.js";
import {
  LIVE_PART_MINUTES,
  LIVE_TEXT,
  alreadyRecordingMessage,
  liveLimitText,
  liveRefusal,
  liveStatusOf,
  liveStatusText,
  liveStreamFailure,
  liveSubmitTitle,
  offersFromStart,
  recordingParts,
  recordingSpaceIssue,
  scheduledStart,
  streamTitle,
} from "../lib/live-form.js";
import { clipLabel, clipSuffix, parseClip } from "../lib/clip.js";
import { describeVideoNumbers, parseVideoNumbers } from "../lib/video-numbers.js";
import { playlistFolderIn, preparePlaylistArchive } from "../lib/playlist-archive.js";
import { playlistOutcome } from "../lib/playlist-outcome.js";
import { audioLanguages, languageSuffix, takesAudioLanguage } from "../lib/audio-language.js";
import { parseSubtitleValue, subtitleTracks, subtitleValue } from "../lib/subtitles.js";
import { getVideoExtras, probeLogin, visitorSpec, ytdlpConfigUsed } from "../lib/config.js";
import { mediaUrlCopied } from "../lib/media-url.js";
import { copyMediaUrls } from "../lib/media-url-copy.js";
import { SITE_BLOCK_MESSAGE, isSiteBlock } from "../lib/site-block.js";
import { customName, forMedia } from "../lib/file-name.js";
import { looksFollowable } from "../lib/follow.js";
import {
  allowChannelDownload,
  galleryLimits,
  galleryPickLimit,
  liveMaxSeconds,
  localTranscriptMaxSeconds,
  localTranscriptOn,
  liveRecordingsLimit,
  playlistMaxItems,
  playlistPickLimit,
  playlistSleep,
  subtitleSleepSec,
} from "../lib/limits.js";
import {
  checkYouTubeCooldown,
  isYouTubeChannelUrl,
  isYouTubePlaylistUrl,
  isYouTubeListUrl,
  isYouTubeRateLimitError,
  listMaxItems,
  planListReservation,
  recordYouTubeRateLimitHit,
  rememberYouTubeSession,
  reserveYouTubeDownload,
  settleYouTubeReservation,
  youTubeBudget,
  youTubeBudgetLine,
} from "../lib/rate-limit.js";
import { SPONSOR_CUTS, parseSponsorCut } from "../lib/sponsorblock.js";
import { ensureFreshTools, hintOutdatedTool } from "../lib/tool-updates.js";
import { GalleryDownloadError, isLoginRequiredError } from "../lib/gallerydl.js";
import { listGallery } from "../lib/gallery-list.js";
import type { PostMedia } from "../lib/post-media.js";
import { isSiteVideo } from "../lib/site-video.js";
import { loadPostMedia } from "../lib/sources/post.js";
import { GalleryMedia, PickNotice, gallerySelection, listingFailure } from "../lib/gallery-pick.js";
import { resolveBrowser } from "../lib/browsers.js";
import { AbortError, errorSummary, isNoMediaError } from "../lib/run.js";
import { ABOUT_URL, SUPPORTED_SITES_URL } from "../lib/docs.js";
import { archiveNote, imagesNote, loadPageMarkdown, obsidianUrl } from "../lib/page-markdown.js";
import { Visitor } from "../lib/visitor.js";
import { DownloadInit, DownloadSession, DownloadSnapshot } from "../lib/download-session.js";
import {
  AlreadyRunningError,
  SettledElsewhereError,
  jobOf,
  readJob,
  runBackgroundJob,
  runVideoJob,
  runningRecordings,
} from "../lib/jobs/client.js";
import {
  followQueue,
  interruptedToast,
  paintRecordingOutcome,
  recordingOutcome,
  paintRecordingSettledElsewhere,
  noteStop,
  recordingControls,
  removedFromQueue,
} from "../lib/jobs/job-toasts.js";
import { jobEnv, settleOnStart } from "../lib/jobs/env.js";
import { jobToast } from "../lib/jobs/job-progress.js";
import {
  fileJob,
  galleryJob,
  galleryLoginHint,
  thumbnailJob,
  transcriptJob,
  websiteJob,
} from "../lib/jobs/other-jobs.js";
import { RangeRead, rangeText, readRange } from "../lib/url-range.js";
import { WEB_PAGE_CHOOSE_WEBSITE, WEB_PAGE_MESSAGE } from "../lib/direct-download.js";
import { finishSession, settledOutcome } from "../lib/jobs/settle.js";
import { alreadyText, countsLine } from "../lib/jobs/queue-view.js";
import { useJobCounts } from "../lib/jobs/use-running-jobs.js";
import { markSettledAfter, videoJob } from "../lib/jobs/video-job.js";
import { entryFromSnapshot, recordDownload } from "../lib/history.js";
import { LinkedFile, linkedFileTitle, linkedFilesNote, loadLinkedFiles } from "../lib/linked-files.js";
import {
  QUALITY_VALUES,
  QualityValue,
  codecSuffix,
  estimateQuality,
  maxHeight,
  qualityTitle,
} from "../lib/estimate.js";
import { formatCount, isPreviewOnly, qualityName } from "../lib/media-info.js";
import { formatClock, plural, progressMessage } from "../lib/format.js";
import { transcriptJobTools } from "../transcript.js";
import {
  DESERTANT,
  DESERTANT_INSTALL_COMMAND,
  LOCAL_TRANSCRIPT_FORMAT,
  LocalStep,
  localFailureTitle,
  localTranscriptPlan,
  thisComputer,
} from "../lib/local-transcript.js";
import { captionsUnlisted } from "../lib/loom.js";
import { downloadsCounted } from "../lib/job-outcome.js";
import { resolveBinary } from "../lib/binary.js";
import { localToolLine, whisperRoot } from "../lib/local-speech.js";
import {
  downloadPath,
  getDenoPath,
  getFormatTitle,
  getFormatValue,
  getGalleryDlPath,
  getIdleTimeoutMs,
  getMonolithPath,
  getVideoFormats,
  getffmpegPath,
  getytdlPath,
  isValidUrl,
  markdownPath,
  normalizeUrl,
  sanitizeVideoTitle,
} from "../utils.js";
import { DownloadView } from "./download-view.js";
import { BatchView } from "./batch-view.js";
import { GalleryPick, GalleryPicker } from "./gallery-picker.js";
import { DownloadHistory, HISTORY_SHORTCUT } from "./history-view.js";
import { ChatAboutLinkAction, openLinkChat } from "./chat-action.js";
import { JobView } from "./job-view.js";
import { MediaPreview } from "./media-preview.js";
import Installer from "./installer.js";
import { installed, missingTools } from "../lib/tool-setup.js";
import { destinationIssue, freeBytes } from "../lib/destination.js";
import { failureActions, openCommand } from "../lib/command-actions.js";
import Updater from "./updater.js";
import { Doctor } from "./doctor.js";

// Rendered only by the Download command, so it also sees that command's own settings (Exact Format Selection).
const prefs = getPreferenceValues<Preferences.Index>();

const FILETYPE_TITLE: Record<Filetype, string> = {
  video: "Video",
  audio: "Audio",
  image: "Image",
  transcript: "Transcript",
  website: "Website",
  file: "File",
};

const FILETYPE_ICON: Record<Filetype, Icon> = {
  video: Icon.Video,
  audio: Icon.Music,
  image: Icon.Image,
  transcript: Icon.Document,
  website: Icon.Globe,
  file: Icon.Box,
};

const QUALITY_TITLE: Record<string, string> = {
  best: "Best",
  "1080": "1080p",
  "720": "720p",
  "480": "480p",
  smallest: "Smallest",
};

const FORMAT_TITLE: Record<string, string> = {
  mp4: "MP4",
  mkv: "MKV",
  webm: "WebM",
  mp3: "MP3",
  m4a: "M4A",
  opus: "Opus",
  flac: "FLAC",
  wav: "WAV",
};

const formatTitle = (value: string) => FORMAT_TITLE[value] ?? value.toUpperCase();

/**
 * Mirror a finished toast onto the download view and record it in the history.
 * `list` is for a playlist: how many videos it saved, and the folder they are in.
 * `runId` is a background job's: its entry takes that id, so settling the job again replaces it instead of adding one.
 * Resolves once the entry is recorded; callers don't wait for it, so the toast is never held up.
 */
function succeedSession(
  session: DownloadSession,
  toast: Toast,
  filePath?: string,
  list?: { items: number; folder: string },
  runId?: string,
): Promise<boolean> {
  session.succeed({ filePath: filePath || undefined, title: toast.title, message: toast.message, ...list });
  if (list?.items === 0) return Promise.resolve(true);
  return recordDownload(entryFromSnapshot(session.getSnapshot(), runId));
}

/** Mirror a failure toast (after `failToast` or a custom one) onto the download view and record it. */
function failSession(session: DownloadSession, toast: Toast, error?: unknown, runId?: string): Promise<boolean> {
  // Stopped while it only waited in the queue: taken out of it, which is what the toast and the view say.
  if (removedFromQueue(session, error)) {
    toast.title = "Removed from Queue";
    toast.message = undefined;
  }
  session.fail({ title: toast.title, message: toast.message, cancelled: error instanceof AbortError });
  return recordDownload(entryFromSnapshot(session.getSnapshot(), runId));
}

/**
 * Turn a rejected runner into a red, copyable failure toast — or a neutral
 * "Cancelled" toast when the user pressed Stop. Returns true for a plain tool
 * failure (not a cancel or a specially handled error), where an outdated-tool
 * hint makes sense.
 */
function failToast(toast: Toast, error: unknown, o?: { list?: boolean }): boolean {
  // Clear the in-flight "Stop" action up front — every failure path below
  // either sets its own actions or wants none, and a dead Stop button left
  // over from startAbortable would do nothing.
  toast.primaryAction = undefined;
  toast.secondaryAction = undefined;
  if (error instanceof AbortError) {
    toast.style = Toast.Style.Failure;
    toast.title = "Cancelled";
    toast.message = undefined;
    return false;
  }
  if (error instanceof LiveStreamError) {
    // Not a tool problem, so no "update yt-dlp" hint.
    toast.style = Toast.Style.Failure;
    const said = liveStreamFailure({
      message: error.message,
      skipped: error.message === new LiveStreamError().message,
      list: Boolean(o?.list),
    });
    toast.title = said.title;
    toast.message = said.message;
    return false;
  }
  const message = error instanceof Error ? error.message : "Unknown error";
  // gallery-dl fails the whole run when only some items do: say what was saved.
  const saved =
    error instanceof GalleryDownloadError && error.files > 0
      ? `${error.files} file${error.files === 1 ? "" : "s"} saved before the failure. `
      : "";
  toast.style = Toast.Style.Failure;
  toast.title = "Download Failed";
  // The toast shows the error itself; Copy Error keeps everything the tool printed.
  toast.message = saved + errorSummary(message);
  return failureActions(toast, message);
}

/** A download this form started: its view once it has one, and the toast that shows its progress. */
type Submission = { key: string; session?: DownloadSession; toast?: Toast };

/** Which download a submit is: one link as one type runs once at a time from this form. */
function submissionKey(values: Form.Values): string {
  return `${values.filetype} ${normalizeUrl(String(values.url ?? "").trim())}`;
}

/**
 * A job's snapshot handler: paints the toast and the view as `paint` does, and keeps the toast in step with the queue
 * (`Queued · 2 ahead` while the job waits, `Paused · 61%` while it is paused; the view waits through a pause).
 */
function withQueue(toast: Toast, paint: (s: DownloadSnapshot) => void): (s: DownloadSnapshot) => void {
  const follow = followQueue(toast);
  return (s) => {
    paint(s);
    follow(s);
  };
}

/** Take a job's progress into its download view and toast. A field `jobToast` does not give is left as it is. */
function adoptSnapshot(session: DownloadSession, toast: Toast, s: DownloadSnapshot): void {
  session.adopt(s);
  const { title, message } = jobToast(s);
  if (title !== undefined) toast.title = title;
  if (message !== undefined) toast.message = message;
}

const CLIP_INFO = [
  "Saves only part of the video. Type the start and the end time with a dash between them:",
  "",
  "• 1:30-2:45 saves from 1:30 to 2:45.",
  "• 90-165 is the same, in seconds.",
  "• 1:30- saves from 1:30 to the end.",
  "• -0:45 saves the first 45 seconds.",
  "",
  "Leave it empty for the whole video. A clip is cut at the exact second, so it has to be re-encoded: a long one takes a while. Subtitles and SponsorBlock aren't used for a clip.",
].join("\n");

const SPONSORBLOCK_INFO = [
  "Cuts parts out of the downloaded file that viewers have marked on SponsorBlock (YouTube only):",
  "",
  "• Sponsors: paid promotion.",
  "• Self-Promotion: the channel's own merchandise and memberships, and reminders to like and subscribe.",
  "• Intros and Outros: opening and closing sequences, recaps and previews.",
  "",
  "A video nobody has marked is saved whole. yt-dlp asks sponsor.ajay.app about the video. The default is the Video: SponsorBlock preference.",
].join("\n");

/** Put the page's article on the clipboard as Markdown, without saving a file. */
/** The person of the chosen browser, to read the link they gave as (see `Visitor`). */
function thePerson(): Visitor | undefined {
  const spec = visitorSpec();
  return spec && new Visitor(spec);
}

async function copyPageAsMarkdown(url: string) {
  const controller = new AbortController();
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Reading Page",
    primaryAction: { title: "Stop", onAction: () => controller.abort() },
  });
  try {
    const page = await loadPageMarkdown(url, { signal: controller.signal, visitor: thePerson() });
    await Clipboard.copy(page.markdown);
    toast.style = Toast.Style.Success;
    toast.title = "Copied as Markdown";
    toast.message = [page.title, archiveNote(page.archive)].filter(Boolean).join(" · ");
    toast.primaryAction = undefined;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    toast.style = Toast.Style.Failure;
    toast.title = error instanceof AbortError ? "Cancelled" : "Couldn't Read the Page";
    toast.message = error instanceof AbortError ? undefined : errorSummary(message);
    toast.primaryAction =
      error instanceof AbortError ? undefined : { title: "Copy Error", onAction: () => Clipboard.copy(message) };
  }
}

/** Put a saved transcript on the clipboard, read from its file when asked for. */
async function copyTranscript(filePath: string) {
  let transcript: string;
  try {
    transcript = fs.readFileSync(filePath, "utf-8");
  } catch {
    await showToast({ style: Toast.Style.Failure, title: "Couldn't Read the Transcript" });
    return;
  }
  await Clipboard.copy(transcript);
}

type DownloadFormProps = {
  initialUrl: string;
  /** The Clip field's text, for a link opened with a moment to download. */ initialClip?: string;
};

export function DownloadForm({ initialUrl, initialClip }: DownloadFormProps) {
  const audioPreferred = prefs.videoMediaType === "audio";
  const { push, pop } = useNavigation();
  // Background downloads running, waiting or paused, from this form or an earlier one: the form says so above the link.
  const jobCounts = useJobCounts();
  const backgroundLine = countsLine(jobCounts);

  const [url, setUrl] = useState(initialUrl);
  const [partMinutes, setPartMinutes] = useState("0");
  const [pickedFiletype, setFiletype] = useState<Filetype>(() =>
    isValidUrl(initialUrl) ? defaultFiletype(detectSource(initialUrl), audioPreferred) : "video",
  );
  const [filetypeTouched, setFiletypeTouched] = useState(false);
  // Controlled so the Quality size estimates follow the chosen container.
  const [container, setContainer] = useState<string>(prefs.videoContainer);
  const [codec, setCodec] = useState("auto");
  const [audioLanguage, setAudioLanguage] = useState("");
  const [galleryMedia, setGalleryMedia] = useState<GalleryMedia>("all");
  const [quality, setQuality] = useState<string>(prefs.videoQuality);
  const [exactFormat, setExactFormat] = useState("auto");
  const [destination, setDestination] = useState([downloadPath]);
  const [noteDestination, setNoteDestination] = useState([markdownPath]);
  // Controlled because the Markdown mode needs no monolith: the tool check follows it.
  const [saveMode, setSaveMode] = useState<string>(prefs.webpageSaveMode);
  // Controlled so a mistyped time shows under the field, and so a new link starts without the last one's clip.
  const [clipText, setClipText] = useState(initialClip ?? "");
  const [saveAsGif, setSaveAsGif] = useState(false);
  const [videoNumbersText, setVideoNumbersText] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [editingUrl, setEditingUrl] = useState(false);
  // The submit that is on its way to a job. Ref (not state) so a rapid second
  // submit sees it synchronously — a re-render would race with the click. Refs
  // update inside the same event loop turn that set them. Let go of once the
  // job has started: the next link can be downloaded while the last one runs.
  const starting = useRef<Submission | null>(null);
  // The downloads this form follows, by link and type, so submitting one again
  // brings its live view back (with its Stop action) instead of an error.
  const following = useRef(new Map<string, Submission>());
  // The toast on screen, when a download put it there: an earlier download's progress must not paint over it.
  const shownToast = useRef<Toast | null>(null);
  // The latest render's submit, for a pick that comes back from Pick Items after the form has rendered again.
  const latestSubmit = useRef<((values: Form.Values, pick?: GalleryPick, settled?: boolean) => Promise<void>) | null>(
    null,
  );
  // A submit made while the link was still being checked: it goes on by itself once the form knows what the link is.
  const [waiting, setWaiting] = useState<{ values: Form.Values; url: string; toast: Toast }>();
  // Controller for the metadata (--dump-json) fetch. usePromise replaces this on
  // every re-run and aborts the prior one, so editing the URL or dismissing the
  // form kills the in-flight yt-dlp metadata child instead of orphaning it.
  const metaAbortable = useRef<AbortController>(null);
  // The same for gallery-dl's look at what the link holds.
  const postAbortable = useRef<AbortController>(null);
  // The same for the playlist's list of videos.
  const listAbortable = useRef<AbortController>(null);
  // And for the page read for its linked files.
  const linkedAbortable = useRef<AbortController>(null);
  // Controlled: the list of files is only fetched, and shown, while this is on.
  const [withLinked, setWithLinked] = useState<boolean>(Boolean(prefs.webpageLinkedFiles));
  // Copy Media URL asks the site once at a time: a second press while it asks does nothing. Its request ends with the form.
  const copyingMediaUrl = useRef(false);
  const mediaUrlAbortable = useRef<AbortController | null>(null);
  useEffect(() => () => mediaUrlAbortable.current?.abort(), []);
  const galleryListing = useRef<AbortController | null>(null);

  /**
   * Wire an AbortController to a toast and the download view: returns the
   * signal that stops the job. The toast's first action becomes "Stop
   * Download". Every download is a job the worker runs, so only Stop Download
   * ends it: leaving the form or the command lets it run on.
   */
  function startAbortable(toast: Toast, session?: DownloadSession): AbortSignal {
    const controller = new AbortController();
    const stop = () => {
      if (session) noteStop(session);
      controller.abort();
    };
    toast.primaryAction = { title: "Stop Download", onAction: stop };
    session?.onStop(stop);
    showsProgressOf(toast);
    return controller.signal;
  }

  /** The submit being started shows its progress on `toast`, which is on screen from now on. */
  function showsProgressOf(toast: Toast) {
    shownToast.current = toast;
    if (starting.current) starting.current.toast = toast;
  }

  /** A job's progress, on its view and on its toast while no later download of this form has the screen. */
  function progressOn(
    toast: Toast,
    session: DownloadSession,
    paint = (s: DownloadSnapshot) => adoptSnapshot(session, toast, s),
  ) {
    const follow = withQueue(toast, paint);
    return (s: DownloadSnapshot) => (shownToast.current === toast ? follow(s) : session.adopt(s));
  }

  /** The job runs in the background from here on: the form is free for the next link. */
  function jobStarted(session: DownloadSession, dir: string) {
    session.attachJob(dir);
    starting.current = null;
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
      toast.primaryAction = {
        title: "Open Download History",
        onAction: () => openCommand("history"),
      };
      toast.secondaryAction = undefined;
      session.fail({ title: said.title, cancelled: true });
      // The running download itself, on top of this submit's view, which has nothing to show.
      push(<JobView dir={error.dir} />);
      return true;
    }
    if (error instanceof SettledElsewhereError) {
      // The other command recorded it; this one only says how it ended.
      const elsewhere = settledOutcome(error.dir);
      if (paintRecordingSettledElsewhere(toast, session, elsewhere)) return true;
      if (elsewhere && elsewhere.outcome.status !== "done") {
        toast.style = Toast.Style.Failure;
        toast.title = elsewhere.outcome.title;
        toast.message = elsewhere.outcome.message;
        toast.primaryAction = undefined;
        toast.secondaryAction = undefined;
        finishSession(session, elsewhere.outcome, elsewhere.finishedAt);
        return true;
      }
      toast.style = Toast.Style.Success;
      toast.title = "Download Finished";
      toast.message = "See it in Download History.";
      toast.primaryAction = undefined;
      toast.secondaryAction = undefined;
      session.succeed({ title: "Download Finished", message: "See it in Download History." });
      return true;
    }
    return false;
  }

  // A Spotify link is refused: the form shows no fields for it, as for a link it can't use, and says why.
  const spotifyLink = isValidUrl(url) && isSpotify(url);
  const validUrl = isValidUrl(url) && !spotifyLink;
  // What the address alone says; what the link really is (`source`) is settled below, once the tools were asked.
  const detected = useMemo(() => detectSource(url), [url]);
  // A numbered range in a link to files (`file[001-025].zip`): its files are picked in Download Links.
  const range: RangeRead = useMemo(() => (validUrl ? readRange(normalizeUrl(url)) : { kind: "none" }), [url, validUrl]);

  // Probe every link whose source has yt-dlp filetypes — whatever is picked —
  // so the Filetype dropdown offers only what this link can give: no Video for
  // an audio-only track, no Transcript without captions, only Website for a
  // page with no media (a Wikipedia article), Video next to Image for a
  // gallery link that is a video (a Reddit or Instagram video).
  const shouldFetchMeta = useMemo(
    () =>
      validUrl &&
      range.kind === "none" &&
      probesWithYtdlp(detected, normalizeUrl(url)) &&
      installed("yt-dlp") &&
      (!isYouTube(url) || installed("deno")),
    [validUrl, detected, url, refresh, range.kind],
  );

  // Whether a post on X or TikTok is photos, and whether a site without a list here has images, only gallery-dl can
  // tell: it is asked at the same time as yt-dlp, which sees the videos.
  const shouldReadPost = useMemo(
    () => validUrl && range.kind === "none" && mayHoldImages(url) && installed("gallery-dl"),
    [validUrl, url, refresh, range.kind],
  );
  const { data: postRead, isLoading: postLoading } = usePromise(
    async (u: string, readIt: boolean): Promise<{ url: string; media?: PostMedia } | undefined> => {
      if (!readIt) return undefined;
      const { spec } = resolveBrowser(prefs.cookiesFromBrowser, prefs.cookiesFromBrowserCustom);
      const media = await loadPostMedia(normalizeUrl(u), {
        signal: postAbortable.current?.signal,
        cookiesFromBrowser: spec || undefined,
      });
      return { url: u, media };
    },
    [url, shouldReadPost],
    { onError: () => undefined, abortable: postAbortable },
  );
  // As with the yt-dlp probe, only this link's answer counts.
  const postPending = shouldReadPost && (postLoading || postRead?.url !== url);
  const postMedia = shouldReadPost && !postPending ? postRead?.media : undefined;

  const {
    data: probed,
    isLoading: metaLoading,
    revalidate: refetchMeta,
  } = usePromise(
    async (u: string, fetchIt: boolean): Promise<{ url: string; video?: Video; error?: Error } | undefined> => {
      if (!fetchIt) return undefined;
      const denoPath = getDenoPath();
      const { cookiesFromBrowser, loginIfRefused } = probeLogin(u);
      try {
        if (isYouTube(u)) {
          const cooldown = await checkYouTubeCooldown({ url: u, cookiesFromBrowser });
          if (cooldown.blocked) return { url: u, error: new Error(cooldown.message) };
        }
        // A stream that hasn't started gets a second look, which tells when it is scheduled to.
        const data = await fetchVideoOrUpcomingInfo(
          getytdlPath(),
          u,
          prefs.forceIpv4,
          fs.existsSync(denoPath) ? denoPath : undefined,
          {
            signal: metaAbortable.current?.signal,
            timeoutMs: getIdleTimeoutMs(),
            cookiesFromBrowser,
            loginIfRefused,
            // A gallery link is read by its own site's extractors (see `galleryVideoExtractors`).
            extractors: galleryVideoExtractors(u),
            useConfig: ytdlpConfigUsed(),
          },
        );
        if (cookiesFromBrowser && isYouTube(u)) void rememberYouTubeSession(u, cookiesFromBrowser, data);
        // A live stream's title carries the date and minute yt-dlp adds to it: shown and saved without.
        const title = isLiveStream(data) ? streamTitle(data) : data.title;
        return { url: u, video: { ...data, title: sanitizeVideoTitle(title) } };
      } catch (error) {
        if (error instanceof AbortError) throw error;
        if (isYouTube(u) && isYouTubeRateLimitError(error)) {
          const notice = await recordYouTubeRateLimitHit({ url: u, cookiesFromBrowser, error });
          if (notice) return { url: u, error: new Error(notice.message) };
        }
        return { url: u, error: error instanceof Error ? error : new Error(String(error)) };
      }
    },
    [url, shouldFetchMeta],
    { onError: () => undefined, abortable: metaAbortable },
  );
  // Only this link's finished probe counts: while a new one runs, `probed` is the previous link's.
  const probe = shouldFetchMeta && !metaLoading && probed?.url === url ? probed : undefined;
  // On a gallery site only one video of the site's own counts: an album, a carousel, a photo or
  // a video found on a page the post links to stays gallery-dl's Image.
  const video =
    probe?.video &&
    (detected !== "gallery" || (isSingleVideo(probe.video) && isGallerySiteVideo(url, probe.video.extractor_key)))
      ? probe.video
      : undefined;
  const probeFailure = probe?.error;
  const noVideo =
    detected !== "gallery" && !!probeFailure && isNoMediaError(probeFailure.message, detected === "video");
  const source = validUrl ? postSource(detected, url, postMedia, noVideo) : detected;
  // A link the address didn't show to be a gallery, and one it is all the same.
  const foundPost = source === "gallery" && detected !== "gallery" ? { detected, media: postMedia } : undefined;
  // A gallery link where yt-dlp finds nothing still has its images: it isn't a page to save.
  const noMedia = source !== "gallery" && noVideo;
  // A video on a site this extension has no list of: the page is for the video, so it is preselected.
  const siteVideo = detected === "webpage" && !!video && isSiteVideo(normalizeUrl(url), video);
  const linkProbe: LinkProbe | undefined = video
    ? { kind: "media", video }
    : noVideo
      ? { kind: "no-media" }
      : undefined;
  // Transcript: Transcribe Locally Without Captions, on a Mac that can: a video without captions keeps Transcript.
  const localOn = localTranscriptOn();
  const localMax = localOn ? localTranscriptMaxSeconds() : undefined;
  const linkOptions = probedFiletypes(
    source,
    linkProbe,
    validUrl ? normalizeUrl(url) : "",
    localOn ? { maxSeconds: localMax } : undefined,
    foundPost,
  );
  // A range is many files: File only, handed to Download Links.
  const filetypeOptions = range.kind === "none" ? linkOptions.options : (["file"] as Filetype[]);
  const unavailable = range.kind === "none" ? linkOptions.unavailable : [];

  // Keep Filetype valid for the URL: the source default until the user picks
  // one, and even then a type this link offers (e.g. Video was picked, then a
  // Pinterest link is pasted, which only supports Image). Derived on every
  // render — an effect lagged one render behind a new link, so the dropdown
  // briefly held a type the link doesn't offer.
  const filetype = !validUrl
    ? pickedFiletype
    : chooseFiletype(
        filetypeOptions,
        filetypeTouched ? pickedFiletype : undefined,
        probedDefaultFiletype(
          source,
          filetypeOptions,
          audioPreferred,
          foundPost && { ...foundPost, videoFound: !!video },
          siteVideo,
        ),
      );
  const ytdlpBound = resolveTool(source, filetype) === "yt-dlp";
  // Until it is known whether a post is a video or images, the preselected Video is a guess, and Image could be either
  // a thumbnail or the post's images. A page of a site without a list here can turn out to be images or a video too,
  // and once its video is found it can still be images with one.
  const metaPending = shouldFetchMeta && (metaLoading || probed?.url !== url);
  const undecided =
    validUrl &&
    ((detected === "video" && postPending && (!filetypeTouched || filetype === "image")) ||
      (detected === "webpage" && !filetypeTouched && (postPending || (filetype === "website" && metaPending))));

  // A webpage saved with its linked files: read the page for them, so they can be picked.
  const wantLinked = validUrl && filetype === "website" && withLinked;
  // Read the page once the link has stopped changing: a link typed by hand is a valid one at
  // many points on the way, some of them another site's address.
  const [settledUrl, setSettledUrl] = useState(url);
  useEffect(() => {
    const timer = setTimeout(() => setSettledUrl(url), 500);
    return () => clearTimeout(timer);
  }, [url]);
  const listLinked = wantLinked && settledUrl === url;
  const { data: linkedList, isLoading: linkedLoading } = usePromise(
    async (u: string, fetchIt: boolean): Promise<{ url: string; files?: LinkedFile[] } | undefined> => {
      if (!fetchIt) return undefined;
      const signal = linkedAbortable.current?.signal;
      try {
        return { url: u, files: await loadLinkedFiles(normalizeUrl(u), { signal, visitor: thePerson() }) };
      } catch (error) {
        if (signal?.aborted) throw error;
        // Without the list they are looked for again when the page is saved, as the form says then.
        return { url: u };
      }
    },
    [url, listLinked],
    { onError: () => undefined, abortable: linkedAbortable },
  );
  const linkedReady = listLinked && !linkedLoading && linkedList?.url === url;
  const linkedFiles = linkedReady ? linkedList?.files : undefined;

  // A playlist or channel link (the probe read its first video): list its
  // videos, so some can be picked instead of downloading all of them.
  const playlistLink = isPlaylistProbe(video) || (validUrl && isYouTubeListUrl(url));
  const { data: listed, isLoading: listLoading } = usePromise(
    async (u: string, fetchIt: boolean): Promise<{ url: string; list?: PlaylistInfo } | undefined> => {
      if (!fetchIt) return undefined;
      const denoPath = getDenoPath();
      const { cookiesFromBrowser, loginIfRefused } = probeLogin(u);
      try {
        if (isYouTube(u)) {
          const cooldown = await checkYouTubeCooldown({ url: u, cookiesFromBrowser });
          if (cooldown.blocked) return { url: u };
        }
        const list = await fetchPlaylist(
          getytdlPath(),
          u,
          prefs.forceIpv4,
          fs.existsSync(denoPath) ? denoPath : undefined,
          {
            signal: listAbortable.current?.signal,
            timeoutMs: getIdleTimeoutMs(),
            cookiesFromBrowser,
            loginIfRefused,
            limit: playlistPickLimit(),
            useConfig: ytdlpConfigUsed(),
          },
        );
        return { url: u, list };
      } catch (error) {
        if (error instanceof AbortError) throw error;
        if (isYouTube(u) && isYouTubeRateLimitError(error)) {
          await recordYouTubeRateLimitHit({ url: u, cookiesFromBrowser, error });
        }
        // Without the list the whole playlist is downloaded, as the form says then.
        return { url: u };
      }
    },
    [url, playlistLink && shouldFetchMeta && !metaLoading && !!video],
    { onError: () => undefined, abortable: listAbortable },
  );
  const listReady = playlistLink && !metaLoading && (!video || (!listLoading && listed?.url === url));
  const playlist = listReady ? listed?.list : undefined;
  // Video and Audio take the playlist; Transcript and Image read its first video.
  const asPlaylist = playlistLink && ytdlpBound && (filetype === "video" || filetype === "audio");

  // The required tools must all exist; otherwise the form is replaced by the Installer.
  const missing = useMemo(
    () => (validUrl ? missingTools(requiredTools(source, filetype, url, saveMode)) : []),
    [source, filetype, url, validUrl, saveMode, refresh],
  );
  const missingTool = missing[0];
  const { data: budget, revalidate: refreshBudget } = usePromise(
    async (show: boolean, link: string) =>
      show ? youTubeBudget({ cookiesFromBrowser: getVideoExtras(link).cookiesFromBrowser }) : undefined,
    [!missingTool && validUrl && isYouTube(url) && ytdlpBound, url],
    { onError: () => undefined },
  );
  // Outdated tools are the usual cause of failed downloads (yt-dlp's HTTP 403s,
  // gallery-dl's broken extractors), so the first time the form needs a set of
  // tools, check them, offer to update, and re-fetch the metadata once an update
  // lands. The metadata fetch itself doesn't wait for the answer.
  const checkedTools = useRef(new Set<string>());
  useEffect(() => {
    if (!validUrl || missingTool) return;
    const tools = requiredTools(source, filetype, url, saveMode);
    const key = tools.join(",");
    if (tools.length === 0 || checkedTools.current.has(key)) return;
    checkedTools.current.add(key);
    void ensureFreshTools(tools).then((outcome) => {
      if (outcome === "updated") refetchMeta();
    });
  }, [validUrl, missingTool, source, filetype, url, saveMode, refetchMeta]);

  // Only the current URL's metadata counts: while a new one loads, `video` is the
  // previous link's. A live link submitted before its probe ends is still refused
  // by yt-dlp itself (see `buildVideoDownloadArgs`).
  // A playlist whose first video is live still has the others (yt-dlp skips the live one).
  const liveStatus = !metaLoading && video && !asPlaylist ? liveStatusOf(video) : undefined;
  // A stream that is live or hasn't started is recorded as Video or Audio: the options of a video file go.
  const liveLink = liveStatus === "live" || liveStatus === "upcoming" ? liveStatus : undefined;
  const recording = !!liveLink && ytdlpBound && (filetype === "video" || filetype === "audio");
  const maxLiveSeconds = recording ? liveMaxSeconds() : undefined;

  /** Start a download view for this submit. yt-dlp metadata, when fetched, fills in the title and details. */
  function openSession(
    init: Omit<DownloadInit, "title" | "meta">,
    withMeta: boolean,
    /** A playlist is shown under its own name, not its first video's title and length. */
    listTitle?: string,
  ): DownloadSession {
    // While a new URL's metadata is still loading, `video` belongs to the previous URL.
    const meta = withMeta && !metaLoading ? video : undefined;
    const session = new DownloadSession({
      ...init,
      title: listTitle ?? meta?.title,
      meta: meta
        ? {
            uploader: meta.uploader ?? meta.channel ?? undefined,
            duration: listTitle ? undefined : meta.duration || undefined,
            thumbnail: meta.thumbnail ?? undefined,
            source: meta.extractor_key ?? undefined,
            // A stream that hasn't started: when it is scheduled to, for the wait's toast and view.
            ...(init.live && scheduledStart(meta) ? { startsAt: scheduledStart(meta) } : {}),
          }
        : undefined,
    });
    if (starting.current) {
      starting.current.session = session;
      following.current.set(starting.current.key, starting.current);
    }
    push(<DownloadView session={session} />);
    return session;
  }

  // A listing for Gallery Media ends with what it was asked for.
  useEffect(() => () => galleryListing.current?.abort(), [url, filetype, galleryMedia]);

  const toMarkdownFolder = filetype === "website" && isMarkdownMode(saveMode) && markdownPath !== downloadPath;
  const selectedFolder = toMarkdownFolder ? noteDestination : destination;

  /** Give up a submit that waits for the link's check. */
  function stopWaiting() {
    if (!waiting) return;
    void waiting.toast.hide();
    setWaiting(undefined);
  }
  useEffect(() => {
    if (!waiting) return;
    if (waiting.url !== url) return stopWaiting();
    if (undecided) return;
    stopWaiting();
    // What the link turned out to be needs a tool that isn't here: the form shows how to install it.
    if (missingTool) return;
    // The type and the folder are the ones the form shows now: a page that is a video doesn't go to the notes' folder.
    void latestSubmit.current?.({ ...waiting.values, filetype, destination: selectedFolder });
  }, [waiting, url, undecided]);

  // No hook may come after this: React counts them, and the form would fail as a tool goes missing.
  if (missingTool && !editingUrl) {
    // Other types that work with what's installed, so a missing tool doesn't trap
    // the user — e.g. an unknown site defaults to Website, but Video may work.
    const alternatives = installedAlternatives(source, filetype, url, installed);
    // A webpage can always be saved as Markdown: that mode needs no monolith.
    const markdownInstead = filetype === "website" && !isMarkdownMode(saveMode);
    return (
      <Installer
        tools={missing}
        onRefresh={() => setRefresh((r) => r + 1)}
        alternatives={
          <>
            <Action title="Edit URL" icon={Icon.Pencil} onAction={() => setEditingUrl(true)} />
            {markdownInstead && (
              <Action title="Save as Markdown Instead" icon={Icon.Document} onAction={() => setSaveMode("markdown")} />
            )}
            {alternatives.map((ft) => (
              <Action
                key={ft}
                title={`Download as ${FILETYPE_TITLE[ft]} Instead`}
                icon={FILETYPE_ICON[ft]}
                onAction={() => {
                  setFiletypeTouched(true);
                  setFiletype(ft);
                }}
              />
            ))}
          </>
        }
      />
    );
  }

  const budgetText = budget ? youTubeBudgetLine(budget) : undefined;
  // A video without captions that Transcript will transcribe on this computer: say so, and what it asks of the site.
  const localTranscriptLine =
    localOn && filetype === "transcript" && !metaLoading && !liveStatus && video && !hasCaptions(video)
      ? `${captionsUnlisted(video) ? "If the site has no transcript of this video, it" : "This video has no captions, so it"} will be transcribed on ${thisComputer()} from its audio: one audio download from the site, then ${localToolLine()}.`
      : undefined;

  // The adaptive status line, plus a details line once yt-dlp metadata is in.
  let statusLabel = "Status";
  let statusText = "Paste a link to download.";
  let detailsText = "";
  const postText = foundPost && postStatus(foundPost, filetype);
  const metaReady = ytdlpBound && !!video && !metaLoading;
  // The channel or list to follow: this link's own, or the channel its video is from.
  const followable = validUrl
    ? [normalizeUrl(url), ...(metaReady ? [video.channel_url, video.uploader_url] : [])].find(
        (link) => !!link && looksFollowable(link),
      )
    : undefined;
  const knownListTitle = playlist?.title ?? video?.playlist_title ?? video?.playlist ?? undefined;
  const listTitle = knownListTitle ?? "Playlist";
  if (validUrl) {
    // While a new URL's metadata loads, `video` still belongs to the previous URL.
    if (metaReady && video && asPlaylist) {
      statusLabel = "Playlist";
      statusText = listTitle;
      const pickLimit = playlistPickLimit();
      const count = playlist?.lists
        ? `${playlist.lists.length} lists`
        : playlist
          ? playlist.truncated
            ? `more than ${pickLimit} videos`
            : plural(playlist.entries.length, "video")
          : video.playlist_count
            ? plural(video.playlist_count, "video")
            : undefined;
      detailsText = [video.uploader ?? video.channel, count, "saved into a folder of its own"]
        .filter(Boolean)
        .join(" · ");
    } else if (metaReady && video) {
      statusLabel = "Title";
      statusText = video.title;
      const best = qualityName(maxHeight(video));
      const views = formatCount(video.view_count);
      detailsText = [
        video.uploader ?? video.channel,
        video.duration ? formatClock(video.duration) : undefined,
        isPreviewOnly(video) ? "only a preview, as the site offers it" : undefined,
        views ? `${views} views` : undefined,
        best ? `up to ${best}` : undefined,
        postMedia?.photos ? `also ${plural(postMedia.photos, "image")}, under Image` : undefined,
      ]
        .filter(Boolean)
        .join(" · ");
    } else if ((shouldFetchMeta && metaLoading) || postPending) {
      statusText = ytdlpBound && !postPending ? "Fetching details…" : "Checking what this link offers…";
    } else if (range.kind === "range") {
      statusLabel = "Range";
      statusText = `${rangeText(range.range)}. Download lists them in Download Links to pick from.`;
    } else if (noMedia && source === "file") {
      statusText = "yt-dlp finds no video or audio in this file, so it is downloaded as it is.";
    } else if (postText) {
      statusText = postText;
    } else if (noMedia) {
      statusText = `No video${postMedia ? ", audio or images" : " or audio"} on this page, so it can only be saved as a webpage.`;
    } else if (probeFailure && ytdlpBound) {
      statusText = `Couldn't read this link's details: ${errorSummary(probeFailure.message, 200, { videoSite: source === "video" })} The download may still work.`;
    } else if (video && !ytdlpBound && filetypeOptions.some((ft) => resolveTool(source, ft) === "yt-dlp")) {
      statusText = `This page has a video${video.title ? ` (“${video.title}”)` : ""}. Choose it under Filetype to download it.`;
    } else if (ytdlpBound) {
      statusText = "Ready to download.";
    } else {
      // gallery / webpage — explain what this source supports and why.
      statusText = filetypeGuidance(source, url);
    }
  }

  // What the Filetype info says: the source's guidance until the probe is in,
  // then what this link offers and why the rest isn't there.
  const unavailableNote = unavailable.length
    ? `Not available for this link: ${unavailable.map((u) => `${FILETYPE_TITLE[u.filetype]} (${u.reason})`).join(", ")}.`
    : "";
  const filetypeInfo = noMedia
    ? source === "file"
      ? "yt-dlp finds no video or audio in this file, so it is downloaded as it is."
      : "yt-dlp finds no video or audio on this page, so it can only be saved as a webpage."
    : video
      ? ["These options were checked against this link.", unavailableNote].filter(Boolean).join(" ")
      : (postText ?? filetypeGuidance(source, url));

  const soundtracks = metaReady && video && !playlistLink ? audioLanguages(video) : [];
  const soundtrack = (code: unknown) => soundtracks.find((track) => track.code === code) ?? soundtracks[0];
  const language = soundtrack(audioLanguage)?.code;
  // A playlist's sizes can't be told from its first video.
  const codecs = videoCodecs(container);
  const preferred = recording ? undefined : codecs.find(({ value }) => value === codec);
  const estimates =
    metaReady && video && !asPlaylist
      ? (Object.fromEntries(
          QUALITY_VALUES.map((choice) => [
            choice,
            estimateQuality(video, choice, container, preferred?.value, language),
          ]),
        ) as Record<QualityValue, ReturnType<typeof estimateQuality>>)
      : undefined;

  // Part of one video, or a caption track of it: neither applies to a whole playlist.
  const mediaFiletype = ytdlpBound && (filetype === "video" || filetype === "audio");
  const maxPlaylistForForm = asPlaylist ? playlistMaxItems(filetype === "audio" ? "audio" : "video") : undefined;
  const { clip, error: clipError } = mediaFiletype && !asPlaylist ? parseClip(clipText, video?.duration) : {};
  // Videos typed by number (`533-618`), also past the ones the picker lists.
  // A cut-off list has more videos than it shows: a count that says otherwise is of the part that was read.
  const countedTotal =
    playlist?.truncated && (video?.playlist_count ?? 0) <= playlist.entries.length ? undefined : video?.playlist_count;
  const playlistTotal = playlist && !playlist.truncated ? playlist.entries.length : countedTotal || undefined;
  const { items: typedVideos, error: videoNumbersError } = asPlaylist
    ? parseVideoNumbers(videoNumbersText, playlistTotal)
    : { items: [] as number[], error: undefined };
  const tracks = metaReady && video && !playlistLink ? subtitleTracks(video) : [];

  const formats = metaReady && video && !asPlaylist ? getVideoFormats(video) : [];
  const gifOffered =
    filetype === "video" && metaReady && !!video && isSingleVideo(video) && !playlistLink && !liveStatus;
  const gifSelected = gifOffered && saveAsGif;

  function selectedFormat(type: Filetype, values: Form.Values) {
    const gif = type === "video" && gifOffered && Boolean(values.saveAsGif ?? saveAsGif);
    const target = String(values.container ?? container);
    const exact =
      type === "video" && !playlistLink && !recording && !gif && prefs.exactFormatSelection
        ? formats.find((item) => getFormatValue(item) === values.exactFormat)
        : undefined;
    const preference =
      type === "video" && !recording && !gif && !exact
        ? videoCodecs(target).find(({ value }) => value === (values.codec ?? codec))
        : undefined;
    const format = exact
      ? getFormatValue(exact)
      : composeVideoFormat({
          mediaType: type === "audio" ? "audio" : "video",
          quality: String(values.quality ?? quality),
          container: target,
          codec: preference?.value,
          audioFormat: String(values.audioFmt ?? prefs.audioFormat),
        });
    return { format, exact, preference, gif };
  }

  // Copy Media URL: for one video whose details are in, as Video or Audio (not a playlist, a gallery's pictures or a
  // webpage). A live stream gives its stream's address; one that hasn't started or has just ended has none yet.
  const mediaUrlOffered =
    !gifSelected &&
    metaReady &&
    !!video &&
    mediaFiletype &&
    !playlistLink &&
    liveStatus !== "upcoming" &&
    liveStatus !== "ended";

  /** What a link is: the form's own as the tools found it, any other by its address. */
  function sourceOf(link: string) {
    return link === normalizeUrl(url) ? source : detectSource(link);
  }

  const galleryPickOffered = validUrl && source === "gallery" && filetype === "image" && !missingTool;
  function linkChanged(link: string) {
    if (link === normalizeUrl(url)) return false;
    void showToast({
      style: Toast.Style.Failure,
      title: "The Link Changed",
      message: "Check the options and try again.",
    });
    return true;
  }

  function selectedGalleryMedia(values: Form.Values): GalleryMedia {
    const media = values.galleryMedia;
    return media === "all" || media === "image" || media === "video" ? media : galleryMedia;
  }

  const urlError = spotifyLink
    ? SPOTIFY_REFUSAL.title
    : range.kind === "refused"
      ? range.reason
      : url && !validUrl
        ? "Enter a valid URL"
        : ytdlpBound
          ? liveRefusal(liveStatus, filetype)?.title
          : undefined;

  /**
   * True when this submit must not start a download: the same link and type is running from this form already — a
   * double-press of ⌘⏎ would otherwise fire two downloads to the same output template, racing for the same file and
   * corrupting both — or another submit is still on its way to its job.
   */
  async function alreadyFollowed(values: Form.Values): Promise<boolean> {
    // Back to the running download's live view: a new toast here would replace
    // its progress toast, the only Stop control left once the view was closed.
    const same = following.current.get(submissionKey(values));
    if (same?.session) {
      push(<DownloadView session={same.session} />);
      return true;
    }
    if (!starting.current) return false;
    if (!galleryListing.current) {
      shownToast.current = null;
      await showToast({ style: Toast.Style.Failure, title: "The last download is still starting. Try again." });
    }
    return true;
  }

  /**
   * `pick`: Pick Items' choice for a gallery link, downloaded through the gallery branch below like the whole gallery
   * (same checks, toast, history and limits), only with its link and positions. `settled`: the type is what the person
   * wants, whatever the link's check still finds.
   */
  async function handleSubmit(values: Form.Values, pick?: GalleryPick, settled = false) {
    if (missingTool) {
      setEditingUrl(false);
      return;
    }
    if (await alreadyFollowed(values)) return;
    const rawUrl = String(values.url ?? "").trim();
    if (isValidUrl(rawUrl) && isSpotify(rawUrl)) {
      await showToast({ style: Toast.Style.Failure, title: SPOTIFY_REFUSAL.title, message: SPOTIFY_REFUSAL.reason });
      return;
    }
    // No Filetype means the form judged the link invalid and hid its fields.
    if (!isValidUrl(rawUrl) || !values.filetype) {
      await showToast({ style: Toast.Style.Failure, title: "Enter a valid URL" });
      return;
    }
    // Prefix https:// for scheme-less input before any runner sees it (monolith
    // treats a bare host as a local file path).
    const submitUrl = normalizeUrl(rawUrl);
    const ft = values.filetype as Filetype;
    if ((ft === "image" || ft === "video" || ft === "audio") && linkChanged(submitUrl)) return;
    if ((ft === "video" || ft === "audio") && clipText.trim() && (asPlaylist || isYouTubeListUrl(submitUrl))) {
      await showToast({
        style: Toast.Style.Failure,
        title: "A Clip Needs One Video",
        message: "Use a single video URL or clear the clip to download this playlist.",
        primaryAction: { title: "Clear Clip", onAction: () => setClipText("") },
      });
      return;
    }
    // A numbered range is many files: they are listed in Download Links, where each is picked and seen (never
    // downloaded unseen from here), and where same-site downloads go one at a time.
    const submitRange = readRange(submitUrl);
    if (submitRange.kind === "refused") {
      await showToast({ style: Toast.Style.Failure, title: "Can't Download This Link", message: submitRange.reason });
      return;
    }
    if (submitRange.kind === "range") {
      push(<BatchView initialText={submitUrl} />);
      return;
    }
    // What this link turned out to be; a link the form hasn't asked about yet goes by its address.
    const src = sourceOf(submitUrl);
    // A pick belongs to a gallery link's pictures: anything else would download what wasn't picked.
    if (pick && !(ft === "image" && src === "gallery")) {
      await showToast({ style: Toast.Style.Failure, title: "Pick Items Is for Gallery Links" });
      return;
    }
    const markdown = ft === "website" && isMarkdownMode(saveMode);
    const folder = (values.destination as string[] | undefined)?.[0] ?? (markdown ? markdownPath : downloadPath);

    const refusal = resolveTool(src, ft) === "yt-dlp" ? liveRefusal(liveStatus, ft) : undefined;
    if (refusal) {
      await showToast({ style: Toast.Style.Failure, ...refusal });
      return;
    }
    // The clip field is hidden for a recording: a clip typed for another link doesn't hold it up.
    if (clipError && !recording) {
      await showToast({ style: Toast.Style.Failure, title: "Clip", message: clipError });
      return;
    }
    if (undecided && !settled && submitUrl === normalizeUrl(url)) {
      if (waiting) return;
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Checking the Link",
        message: "The download starts by itself.",
      });
      toast.primaryAction = {
        title: `Download as ${FILETYPE_TITLE[ft]} Now`,
        onAction: () => {
          setWaiting(undefined);
          void latestSubmit.current?.(values, undefined, true);
        },
      };
      toast.secondaryAction = {
        title: "Cancel",
        onAction: () => {
          void toast.hide();
          setWaiting(undefined);
        },
      };
      setWaiting({ values, url, toast });
      return;
    }
    if (videoNumbersError) {
      await showToast({ style: Toast.Style.Failure, title: "Video Numbers", message: videoNumbersError });
      return;
    }
    // A playlist link is known as one only once it is read: sent before that, it would start as a single video.
    if ((ft === "video" || ft === "audio") && shouldFetchMeta && metaLoading && isYouTubeListUrl(submitUrl)) {
      await showToast({ style: Toast.Style.Failure, title: "Still reading the playlist…" });
      return;
    }
    // Not yet: with no list to pick from, this would start the whole playlist.
    if (asPlaylist && !listReady) {
      await showToast({ style: Toast.Style.Failure, title: "Still listing the playlist's videos…" });
      return;
    }
    // Whether a video without captions is transcribed on this computer is told by its details: until they are in, it would
    // be a caption transcript only.
    if (ft === "transcript" && localOn && shouldFetchMeta && metaLoading && submitUrl === normalizeUrl(url)) {
      await showToast({ style: Toast.Style.Failure, title: "Still reading the video's details…" });
      return;
    }

    // Save as GIF is hidden while the details are read again (after a tool update): without this the whole video would
    // be saved instead.
    if (ft === "video" && saveAsGif && shouldFetchMeta && metaLoading) {
      await showToast({ style: Toast.Style.Failure, title: "Still reading the video's details…" });
      return;
    }

    const submission: Submission = { key: submissionKey(values) };
    starting.current = submission;
    try {
      const wantsGif = ft === "video" && Boolean(values.saveAsGif ?? gifSelected);
      if (wantsGif) {
        if (!gifOffered) {
          await showToast({ style: Toast.Style.Failure, title: "Check the Video Before Saving a GIF" });
          return;
        }
        const seconds = (clip?.end ?? video?.duration ?? 0) - (clip?.start ?? 0);
        if (seconds <= 0 || seconds > 30) {
          const proceed = await confirmAlert({
            title: "Save a Long GIF?",
            message:
              "A GIF can be much larger than the video. Use Clip for a shorter animation, or continue with this selection.",
            icon: Icon.Warning,
            primaryAction: { title: "Save GIF" },
            dismissAction: { title: "Go Back" },
          });
          if (!proceed) return;
        }
      }
      let bytes: number | undefined;
      if (
        ft === "video" &&
        !wantsGif &&
        video &&
        estimates &&
        !recording &&
        !clipText.trim() &&
        submitUrl === normalizeUrl(url)
      ) {
        const { exact, preference } = selectedFormat(ft, values);
        bytes = exact
          ? (exact.filesize ?? exact.filesize_approx)
          : estimateQuality(
              video,
              String(values.quality ?? quality) as QualityValue,
              String(values.container ?? container),
              preference?.value,
              soundtrack(values.audioLanguage ?? language)?.code,
            ).bytes;
      }
      const issue = await destinationIssue(folder, bytes, markdown);
      // A recording grows for hours: it needs room to start with (the worker saves it below the same floor).
      const spaceIssue = issue ?? (recording ? recordingSpaceIssue(await freeBytes(folder)) : undefined);
      if (spaceIssue) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Check Download Folder",
          message: spaceIssue,
          primaryAction: { title: "Open Extension Preferences", onAction: openExtensionPreferences },
        });
        return;
      }
      await runSubmit(submitUrl, ft, src, folder, values, pick);
    } finally {
      if (starting.current === submission) starting.current = null;
      if (following.current.get(submission.key) === submission) following.current.delete(submission.key);
      // How it ended is said where it can be seen, also when a later download has the screen.
      const { toast } = submission;
      if (toast && shownToast.current !== toast) {
        shownToast.current = toast;
        void toast.show();
      }
      refreshBudget();
    }
  }

  // A submit that waited, or that Pick Items sends back, starts with what these fields say now.
  latestSubmit.current = (values, pick, settled) =>
    handleSubmit(
      {
        ...values,
        ...{ quality, container, codec, exactFormat, galleryMedia, saveMode, partMinutes },
        saveAsGif: gifSelected,
        audioLanguage: language,
        linkedFiles: withLinked,
      },
      pick,
      settled,
    );

  /**
   * Pick Items, for a gallery link as Image: refuses what Download refuses before anything is asked of the site (a
   * download already running from this form, a Cookies from Browser setting that can't work, a folder it can't save
   * to), then lists the gallery in a grid. The pick comes back here and starts as Download does.
   */
  async function pickGalleryItems(values: Form.Values) {
    if (missingTool) return;
    if (await alreadyFollowed(values)) return;
    const rawUrl = String(values.url ?? "").trim();
    if (!isValidUrl(rawUrl) || values.filetype !== "image" || sourceOf(normalizeUrl(rawUrl)) !== "gallery") {
      await showToast({ style: Toast.Style.Failure, title: "Pick Items Is for Gallery Links" });
      return;
    }
    const link = normalizeUrl(rawUrl);
    if (linkChanged(link)) return;
    const browser = resolveBrowser(prefs.cookiesFromBrowser, prefs.cookiesFromBrowserCustom);
    if (browser.warning && detectSource(link) === "gallery") {
      await showToast({
        style: Toast.Style.Failure,
        title: "Cookies from Browser",
        message: browser.warning,
        primaryAction: { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() },
      });
      return;
    }
    const folder = (values.destination as string[] | undefined)?.[0] ?? downloadPath;
    const issue = await destinationIssue(folder, undefined, false);
    if (issue) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Check Download Folder",
        message: issue,
        primaryAction: { title: "Open Extension Preferences", onAction: openExtensionPreferences },
      });
      return;
    }
    push(
      <GalleryPicker
        url={link}
        media={selectedGalleryMedia(values)}
        binaryPath={getGalleryDlPath()}
        limit={galleryPickLimit()}
        sleepRequest={galleryLimits().sleepRequest}
        cookiesFromBrowser={browser.spec || undefined}
        idleMs={getIdleTimeoutMs()}
        loginHint={galleryLoginHint(browser.label)}
        onDownload={(pick) => {
          pop();
          void latestSubmit.current?.(values, pick);
        }}
      />,
    );
  }

  async function runSubmit(
    submitUrl: string,
    ft: Filetype,
    src: ReturnType<typeof detectSource>,
    folder: string,
    values: Form.Values,
    pick?: GalleryPick,
  ) {
    if (ft === "website") {
      const mode = String(values.saveMode ?? prefs.webpageSaveMode);
      const markdown = isMarkdownMode(mode);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Saving Webpage" });
      const session = openSession({ kind: "website", url: submitUrl, folder, format: saveModeLabel(mode) }, false);
      const signal = startAbortable(toast, session);
      session.working();
      // The job once it started, and its history entry: as in the video flow below, the folder is marked settled after it.
      let job: { runId: string; dir: string } | undefined;
      let recorded: Promise<boolean> | undefined;
      // The files the page links to, beside it: the ones picked in the form, or all it lists.
      const wantsLinked = Boolean(values.linkedFiles ?? prefs.webpageLinkedFiles);
      const picked = new Set((values.linkedFileItems as string[] | undefined) ?? []);
      // Only this link's list: while another is loading, the form's is the previous link's.
      const listed = linkedList && normalizeUrl(linkedList.url.trim()) === submitUrl ? linkedList.files : undefined;
      await settleOnStart();
      try {
        const started = await runBackgroundJob(
          jobEnv(),
          websiteJob({
            init: session.getSnapshot(),
            save: markdown
              ? { mode: "markdown", localImages: Boolean(values.localImages ?? prefs.markdownImages) }
              : {
                  mode: "html",
                  binaryPath: getMonolithPath(),
                  noJavaScript: mode === "lightweight",
                  idleMs: getIdleTimeoutMs(),
                },
            linked: wantsLinked
              ? { files: listed && picked.size > 0 ? listed.filter((file) => picked.has(file.url)) : listed }
              : undefined,
            titles: { done: "Webpage Saved", failed: "Download Failed" },
          }),
          {
            stopSignal: signal,
            onSnapshot: progressOn(toast, session),
            onStart: ({ dir }) => jobStarted(session, dir),
          },
        );
        job = { runId: started.runId, dir: started.dir };
        const saved = started.value;
        const { filePath } = saved;
        toast.style = Toast.Style.Success;
        toast.title = "Webpage Saved";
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
        // A note saved into an Obsidian vault opens there.
        const inObsidian = markdown ? obsidianUrl(filePath) : undefined;
        toast.secondaryAction = inObsidian
          ? { title: "Open in Obsidian", onAction: () => open(inObsidian) }
          : { title: "Open File", onAction: () => open(filePath) };
        recorded = succeedSession(session, toast, filePath, undefined, job.runId);
      } catch (error) {
        if (foreignJob(error, toast, session)) return;
        // `job` is set already when painting the success threw after the job had finished.
        job = jobOf(error) ?? job;
        if (!interruptedToast(toast, error)) {
          // The Markdown mode runs no tool, so there's none to suggest updating.
          if (failToast(toast, error) && !markdown) await hintOutdatedTool(toast, "monolith");
        }
        recorded = failSession(session, toast, error, job?.runId);
      } finally {
        // Last, once the entry is in the history: until then a later start would settle the job again.
        if (job) void markSettledAfter(job.dir, recorded);
      }
      return;
    }

    if (ft === "file") {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Downloading File" });
      const session = openSession({ kind: "file", url: submitUrl, folder }, false);
      const signal = startAbortable(toast, session);
      let job: { runId: string; dir: string } | undefined;
      let recorded: Promise<boolean> | undefined;
      await settleOnStart();
      try {
        const started = await runBackgroundJob(
          jobEnv(),
          fileJob({ init: session.getSnapshot(), titles: { done: "File Downloaded", failed: "Download Failed" } }),
          {
            stopSignal: signal,
            onSnapshot: progressOn(toast, session),
            onStart: ({ dir }) => jobStarted(session, dir),
          },
        );
        job = { runId: started.runId, dir: started.dir };
        const { filePath } = started.value;
        toast.style = Toast.Style.Success;
        toast.title = "File Downloaded";
        toast.message = path.basename(filePath);
        // Shown, not opened: the file may be a program or an installer.
        toast.primaryAction = { title: "Open Folder", onAction: () => showInFinder(filePath) };
        toast.secondaryAction = undefined;
        recorded = succeedSession(session, toast, filePath, undefined, job.runId);
      } catch (error) {
        if (foreignJob(error, toast, session)) return;
        job = jobOf(error) ?? job;
        if (!interruptedToast(toast, error)) {
          failToast(toast, error);
          // No tool downloaded it: Check Tools has nothing to say about it.
          if (toast.secondaryAction?.title === "Check Tools") toast.secondaryAction = undefined;
          // A page about the file, not the file: where the link offers Website, say so.
          const message = error instanceof Error ? error.message : "";
          if (
            message === WEB_PAGE_MESSAGE &&
            supportedFiletypes(detectSource(submitUrl), submitUrl).includes("website")
          ) {
            toast.message = WEB_PAGE_CHOOSE_WEBSITE;
          }
        }
        recorded = failSession(session, toast, error, job?.runId);
      } finally {
        if (job) void markSettledAfter(job.dir, recorded);
      }
      return;
    }

    const extras = getVideoExtras(submitUrl);
    if (extras.cookieWarning && !(ft === "image" && src === "gallery")) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Cookies from Browser",
        message: extras.cookieWarning,
        primaryAction: { title: "Open Extension Preferences", onAction: openExtensionPreferences },
      });
      return;
    }
    if (ft === "transcript") {
      // A video the probe shows without any captions is transcribed on this computer, when the person turned that on: the
      // cap and the tool are checked, and the audio download's slot in the YouTube hour is reserved, before the job
      // starts. Any other video is today's caption transcript, which reserves and counts nothing.
      const probedHere = video && submitUrl === normalizeUrl(url) ? video : undefined;
      const root = localOn ? whisperRoot() : undefined;
      const desertantPath = localOn && !root ? resolveBinary(DESERTANT) : "";
      const plan = localTranscriptPlan({
        on: localOn,
        video: probedHere,
        maxSeconds: localMax,
        desertantPath,
        desertantFound: desertantPath !== "" && fs.existsSync(desertantPath),
        whisperRoot: root,
      });
      if (plan.kind === "refuse") {
        await showToast({
          style: Toast.Style.Failure,
          title: plan.title,
          message: plan.message,
          primaryAction: plan.install
            ? {
                title: "Copy Install Command",
                onAction: async () => {
                  await Clipboard.copy(DESERTANT_INSTALL_COMMAND);
                  await showHUD("Copied the Install Command");
                },
              }
            : { title: "Open Extension Preferences", onAction: openExtensionPreferences },
        });
        return;
      }
      const local = plan.kind === "local" ? plan.local : undefined;
      // Downloads that finished while no command was open count in the hour first.
      await settleOnStart();
      const rateCheck = local
        ? await reserveYouTubeDownload({
            url: submitUrl,
            cookiesFromBrowser: extras.cookiesFromBrowser,
            count: 1,
            video: probedHere,
          })
        : undefined;
      if (rateCheck && !rateCheck.allowed) {
        await showToast({ style: Toast.Style.Failure, title: rateCheck.title, message: rateCheck.message });
        return;
      }
      const toast = await showToast({ style: Toast.Style.Animated, title: "Extracting Transcript" });
      const session = openSession({ kind: "transcript", url: submitUrl, folder, format: "Plain text" }, true);
      const signal = startAbortable(toast, session);
      session.working();
      let job: { runId: string; dir: string } | undefined;
      let recorded: Promise<boolean> | undefined;
      // What the audio download counts in the hour: nothing unless a transcript was made on this computer (see
      // `transcriptDownloads`). Another command that settled the job counted it.
      let counted = 0;
      let settledElsewhere = false;
      const tools = transcriptJobTools();
      try {
        const started = await runBackgroundJob(
          jobEnv(),
          // The same logins the details probe used, so a login-gated video that offered Transcript can give it.
          transcriptJob({
            init: session.getSnapshot(),
            language: "en",
            tools,
            cookiesFromBrowser: extras.cookiesFromBrowser,
            local,
            rateCheck,
          }),
          {
            stopSignal: signal,
            onSnapshot: progressOn(toast, session),
            onStart: ({ dir }) => jobStarted(session, dir),
          },
        );
        job = { runId: started.runId, dir: started.dir };
        const { filePath, local: madeHere } = started.value;
        counted = madeHere ? 1 : 0;
        // The history row says how it was made.
        if (madeHere) session.become("transcript", { format: LOCAL_TRANSCRIPT_FORMAT });
        toast.style = Toast.Style.Success;
        toast.title = "Transcript Saved";
        toast.message = madeHere
          ? `${path.basename(filePath)} · transcribed on ${thisComputer()}`
          : path.basename(filePath);
        toast.primaryAction = { title: "Open", onAction: () => open(filePath) };
        // The worker wrote the file: it is read when asked for, and may have been moved or deleted since.
        toast.secondaryAction = { title: "Copy Transcript", onAction: () => copyTranscript(filePath) };
        recorded = succeedSession(session, toast, filePath, undefined, job.runId);
      } catch (error) {
        if (foreignJob(error, toast, session)) {
          settledElsewhere = error instanceof SettledElsewhereError;
          return;
        }
        // `job` is set already when painting the success threw after the job had finished.
        job = jobOf(error) ?? job;
        // A transcript made on this computer that failed or was stopped after its audio began to arrive still counts.
        const ended = job && local ? readJob(job.dir) : undefined;
        if (ended?.result) counted = downloadsCounted(ended.spec, ended.result);
        if (!interruptedToast(toast, error)) {
          // Rebuilt from the job's result, so it is named like the class but is not an instance of it.
          if (error instanceof Error && error.name === "LocalTranscriptError") {
            const step = (error as { step?: LocalStep }).step;
            // The site refused the audio: the cooldown starts, as for an audio download.
            const notice =
              step === "audio" && isYouTube(submitUrl) && isYouTubeRateLimitError(error)
                ? await recordYouTubeRateLimitHit({
                    url: submitUrl,
                    cookiesFromBrowser: extras.cookiesFromBrowser,
                    video: probedHere,
                    error,
                  })
                : undefined;
            toast.style = Toast.Style.Failure;
            toast.title = notice?.title ?? localFailureTitle(step);
            toast.message = notice?.message ?? error.message;
            toast.primaryAction =
              step === "tool"
                ? {
                    title: "Copy Install Command",
                    onAction: async () => {
                      await Clipboard.copy(DESERTANT_INSTALL_COMMAND);
                      await showHUD("Copied the Install Command");
                    },
                  }
                : step === "cap"
                  ? { title: "Open Extension Preferences", onAction: openExtensionPreferences }
                  : { title: "Copy Error", onAction: () => Clipboard.copy(error.message) };
            toast.secondaryAction = undefined;
          } else if (
            error instanceof Error &&
            error.name === "NoTranscriptError" &&
            (error as { reason?: string }).reason !== "failed"
          ) {
            toast.style = Toast.Style.Failure;
            toast.title = "Transcript Unavailable";
            toast.message = error.message;
            toast.primaryAction = { title: "Chat About Link", onAction: () => openLinkChat(submitUrl) };
          } else if (failToast(toast, error)) await hintOutdatedTool(toast, "yt-dlp");
        }
        recorded = failSession(session, toast, error, job?.runId);
      } finally {
        if (rateCheck?.allowed && rateCheck.reservationId && !settledElsewhere) {
          await settleYouTubeReservation({ reservationId: rateCheck.reservationId, actualCount: counted });
        }
        if (job && !settledElsewhere) void markSettledAfter(job.dir, recorded);
      }
      return;
    }

    if (ft === "image" && src === "gallery") {
      const browser = resolveBrowser(prefs.cookiesFromBrowser, prefs.cookiesFromBrowserCustom);
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Downloading Gallery",
        message: pick ? `0 of ${pick.items.length} picked files` : "0 files",
      });
      // A post or a page that turned out to hold images is read without a login, so it needs no working browser choice.
      if (browser.warning && detectSource(submitUrl) === "gallery") {
        toast.style = Toast.Style.Failure;
        toast.title = "Cookies from Browser";
        toast.message = browser.warning;
        toast.primaryAction = { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() };
        return;
      }

      const loginHint = galleryLoginHint(browser.label);
      const media = selectedGalleryMedia(values);
      if (!pick && media !== "all") {
        const showFailure = (failure: PickNotice) => {
          toast.style = Toast.Style.Failure;
          toast.title = failure.title;
          toast.message = failure.text;
          toast.primaryAction =
            failure.kind === "login"
              ? { title: "Open Extension Preferences", onAction: openExtensionPreferences }
              : undefined;
        };
        const limit = galleryPickLimit();
        toast.title = "Listing Gallery Files";
        toast.message = `Checking up to ${limit} items`;
        const controller = new AbortController();
        galleryListing.current = controller;
        toast.primaryAction = { title: "Stop Download", onAction: () => controller.abort() };
        try {
          const result = await listGallery(getGalleryDlPath(), submitUrl, {
            limit,
            sleepRequest: galleryLimits().sleepRequest,
            cookiesFromBrowser: browser.spec || undefined,
            idleMs: getIdleTimeoutMs(),
            signal: controller.signal,
          });
          if (controller.signal.aborted) throw new AbortError();
          const { items, notice } = gallerySelection(result.listing, media, loginHint);
          const failure = result.listing.error ? listingFailure(result.listing.error, loginHint) : notice;
          if (failure) return showFailure(failure);
          pick = { url: result.url, items: items.map((item) => item.index) };
          toast.title = "Downloading Gallery";
          toast.message = `0 of ${pick.items.length} matching files`;
        } catch (error) {
          if (error instanceof AbortError) failToast(toast, error);
          else
            showFailure(listingFailure({ message: error instanceof Error ? error.message : String(error) }, loginHint));
          return;
        } finally {
          galleryListing.current = null;
        }
      }
      const galleryUrl = pick?.url ?? submitUrl;
      const session = openSession({ kind: "gallery", url: galleryUrl, folder }, false);
      const signal = startAbortable(toast, session);
      let job: { runId: string; dir: string } | undefined;
      let recorded: Promise<boolean> | undefined;
      await settleOnStart();
      try {
        const started = await runBackgroundJob(
          jobEnv(),
          galleryJob({
            init: session.getSnapshot(),
            binaryPath: getGalleryDlPath(),
            options: {
              url: galleryUrl,
              destination: folder,
              cookiesFromBrowser: browser.spec || undefined,
              ...galleryLimits(),
              idleMs: getIdleTimeoutMs(),
              ...(pick ? { items: pick.items } : {}),
            },
            titles: { done: "Gallery Downloaded", failed: "Download Failed" },
            loginHint,
          }),
          {
            stopSignal: signal,
            onSnapshot: progressOn(toast, session),
            onStart: ({ dir }) => jobStarted(session, dir),
          },
        );
        job = { runId: started.runId, dir: started.dir };
        const { files } = started.value;
        if (files === 0) {
          // Exit 0 with nothing new is not a real "success" — surface it
          // honestly instead of a green "0 files" toast.
          toast.style = Toast.Style.Failure;
          toast.title = "Nothing downloaded";
          toast.message = "gallery-dl found no new files — they may already exist, or the gallery needs a login.";
          toast.primaryAction = { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() };
          toast.secondaryAction = undefined;
          recorded = failSession(session, toast, undefined, job.runId);
        } else {
          toast.style = Toast.Style.Success;
          toast.title = "Gallery Downloaded";
          toast.message = `${files} files`;
          toast.primaryAction = { title: "Open Folder", onAction: () => open(folder) };
          toast.secondaryAction = undefined;
          recorded = succeedSession(session, toast, undefined, undefined, job.runId);
        }
      } catch (error) {
        if (foreignJob(error, toast, session)) return;
        // `job` is set already when painting the success threw after the job had finished.
        job = jobOf(error) ?? job;
        if (!interruptedToast(toast, error)) {
          if (isLoginRequiredError(error)) {
            toast.style = Toast.Style.Failure;
            toast.title = "Login Required";
            toast.message = galleryLoginHint(browser.label);
            toast.primaryAction = { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() };
            toast.secondaryAction = undefined;
          } else {
            if (failToast(toast, error)) await hintOutdatedTool(toast, "gallery-dl");
          }
        }
        recorded = failSession(session, toast, error, job?.runId);
      } finally {
        if (job) void markSettledAfter(job.dir, recorded);
      }
      return;
    }

    if (ft === "image") {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Downloading Thumbnail" });
      const session = openSession({ kind: "thumbnail", url: submitUrl, folder }, true);
      const signal = startAbortable(toast, session);
      session.working();
      let job: { runId: string; dir: string } | undefined;
      let recorded: Promise<boolean> | undefined;
      await settleOnStart();
      try {
        const denoPath = getDenoPath();
        const started = await runBackgroundJob(
          jobEnv(),
          thumbnailJob({
            init: session.getSnapshot(),
            binaryPath: getytdlPath(),
            options: {
              url: submitUrl,
              outputTemplate: outputTemplateIn(folder),
              cookiesFromBrowser: extras.cookiesFromBrowser,
              forceIpv4: extras.forceIpv4,
              denoPath: fs.existsSync(denoPath) ? denoPath : undefined,
              idleMs: getIdleTimeoutMs(),
              useConfig: extras.useConfig,
            },
          }),
          {
            stopSignal: signal,
            onSnapshot: progressOn(toast, session),
            onStart: ({ dir }) => jobStarted(session, dir),
          },
        );
        job = { runId: started.runId, dir: started.dir };
        const { filePath } = started.value;
        toast.style = Toast.Style.Success;
        toast.title = "Thumbnail Saved";
        toast.message = filePath ? path.basename(filePath) : undefined;
        toast.primaryAction = {
          title: "Open Folder",
          onAction: () => (filePath ? showInFinder(filePath) : open(folder)),
        };
        if (filePath) {
          toast.secondaryAction = { title: "Open File", onAction: () => open(filePath) };
        } else {
          toast.secondaryAction = undefined;
        }
        recorded = succeedSession(session, toast, filePath, undefined, job.runId);
      } catch (error) {
        if (foreignJob(error, toast, session)) return;
        // `job` is set already when painting the success threw after the job had finished.
        job = jobOf(error) ?? job;
        if (!interruptedToast(toast, error)) {
          if (failToast(toast, error)) await hintOutdatedTool(toast, "yt-dlp");
        }
        recorded = failSession(session, toast, error, job?.runId);
      } finally {
        if (job) void markSettledAfter(job.dir, recorded);
      }
      return;
    }

    // A stream that is live or hasn't started: recorded, not downloaded. Only with this link's details in.
    if (liveLink && video && (ft === "video" || ft === "audio") && submitUrl === normalizeUrl(url)) {
      await runRecording(submitUrl, ft, folder, values, extras, liveLink, video);
      return;
    }

    // video or audio → yt-dlp.
    const { format, exact, preference, gif } = selectedFormat(ft, values);
    const denoPath = getDenoPath();
    // The picked videos of a playlist (none picked: all of them, or up to the per-run limit), a clip, a caption track.
    const picked = [
      ...new Set([
        ...((values.playlistItems as string[] | undefined) ?? []).map(Number).filter(Number.isInteger),
        ...typedVideos,
      ]),
    ].sort((a, b) => a - b);
    // A YouTube playlist or channel tab is a list by its address, also when the probe couldn't
    // say so (none of its first videos could be read): it gets the limit, the pauses and the archive too.
    const isList = asPlaylist || isYouTubeListUrl(submitUrl);
    const maxItems = isList ? playlistMaxItems(ft === "audio" ? "audio" : "video") : undefined;
    const noun = ft === "audio" ? "file" : "video";
    if (!allowChannelDownload() && ((asPlaylist && playlist?.lists?.length) || isYouTubeChannelUrl(submitUrl))) {
      await showToast({
        style: Toast.Style.Failure,
        title: "A Whole Channel",
        message: "It is downloaded step by step in Followed Channels.",
        primaryAction: {
          title: "Download the Whole Channel…",
          onAction: () => openCommand("following", { url: submitUrl, whole: true }),
        },
      });
      return;
    }
    if (isList && maxItems && picked.length > maxItems) {
      await showToast({
        style: Toast.Style.Failure,
        title: `Pick at Most ${plural(maxItems, noun)}`,
        message: `Playlists download at most ${plural(maxItems, noun)} at a time to stay within safe rate limits.`,
      });
      return;
    }
    const list = isList ? { items: picked, maxItems } : undefined;
    const cut = list ? undefined : clip;
    // The soundtrack picked from the ones this link offered (the original comes first), and whether it is a dub.
    const track = list || gif ? undefined : soundtrack(values.audioLanguage ?? language);
    const dub = track && !track.original ? track : undefined;
    // An exact format with picture and sound in one file carries its own
    // soundtrack: saying "German" on a file that isn't would be worse than refusing.
    if (dub && !takesAudioLanguage(format.split("#")[0])) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Audio Language",
        message: `This exact format has its own soundtrack, so it can't be ${dub.title}. Set Exact Format to Auto, or pick a format without sound.`,
      });
      return;
    }
    // Reserve YouTube hourly slots before spawning yt-dlp so concurrent commands cannot exceed the cap.
    const plan = list
      ? planListReservation({ picked: picked.length, cap: maxItems, listed: playlistTotal })
      : { count: 1, upTo: false };
    // Downloads that finished while no command was open count in the hour first.
    await settleOnStart();
    const rateCheck = await reserveYouTubeDownload({
      url: submitUrl,
      cookiesFromBrowser: extras.cookiesFromBrowser,
      ...plan,
      video,
    });
    if (!rateCheck.allowed) {
      await showToast({
        style: Toast.Style.Failure,
        title: rateCheck.title,
        message: rateCheck.message,
      });
      return;
    }
    // A playlist left to download by itself stops at the videos the hourly YouTube limit had left for it.
    if (list && picked.length === 0) list.maxItems = listMaxItems(maxItems, rateCheck.granted);
    // Not for a playlist: its archive knows its videos by id, whatever they are named.
    const codecPart =
      preference && !list
        ? codecSuffix(
            video,
            String(values.quality ?? quality) as QualityValue,
            String(values.container ?? container),
            preference.value,
            track?.code,
          )
        : "";
    const suffix = `${cut ? clipSuffix(cut) : ""}${dub ? languageSuffix(dub) : ""}${codecPart}`;
    // The Video: File Name template, as this download's kind uses it.
    const fileName = forMedia(extras.fileName, ft === "audio");
    const wanted = ft === "video" && !gif && !list && !cut ? parseSubtitleValue(values.subtitles) : undefined;
    // Only a track this link offered: the dropdown's value could be an earlier link's.
    const subtitles =
      wanted && tracks.some((t) => t.code === wanted.code && t.automatic === wanted.automatic) ? wanted : undefined;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: list ? "Downloading Playlist" : ft === "audio" ? "Downloading Audio" : "Downloading Video",
      message: "0%",
    });
    const formatLabel = [
      gif
        ? "GIF · 10 fps"
        : ft === "audio"
          ? formatTitle(String(values.audioFmt ?? prefs.audioFormat))
          : exact
            ? `Format ${exact.format_id}`
            : `${QUALITY_TITLE[String(values.quality ?? quality)] ?? "Best"} · ${formatTitle(String(values.container ?? container))}`,
      preference ? `Prefer ${preference.title}` : undefined,
      cut ? `Clip ${clipLabel(cut)}` : undefined,
      dub ? `Audio: ${dub.title}` : undefined,
      subtitles ? "Subtitles" : undefined,
      list
        ? picked.length > 0
          ? `${plural(picked.length, noun)} picked`
          : list.maxItems
            ? `Up to ${plural(list.maxItems, noun)}`
            : "Whole playlist"
        : undefined,
    ]
      .filter(Boolean)
      .join(" · ");
    const session = openSession(
      { kind: ft === "audio" ? "audio" : "video", url: submitUrl, folder, format: formatLabel },
      true,
      list ? listTitle : undefined,
    );
    // The worker runs it, so it goes on after the form or Raycast closes: only Stop Download ends it.
    const signal = startAbortable(toast, session);
    let savedCount = 0;
    // The background job, once it started: its id names the history entry, and its folder is marked settled at the end.
    let job: { runId: string; dir: string } | undefined;
    // Another command settled the job first: it recorded the download and counted it, so this one does neither.
    let settledElsewhere = false;
    let recorded: Promise<boolean> | undefined;
    // A playlist remembers its finished videos, so downloading it again (after
    // Stop, a block or a failure) skips them without asking the site about each.
    const kind = ft === "audio" ? "audio" : "video";
    const archive = list
      ? preparePlaylistArchive({
          supportPath: environment.supportPath,
          url: submitUrl,
          kind,
          folder,
          // Videos saved by a run before the archive existed, in the playlist's own folder.
          seed:
            isYouTube(submitUrl) && knownListTitle ? { listTitle: knownListTitle, extractor: "youtube" } : undefined,
        })
      : undefined;
    try {
      const started = await runVideoJob(
        jobEnv(),
        videoJob({
          init: session.getSnapshot(),
          gif,
          binaryPath: getytdlPath(),
          options: {
            url: submitUrl,
            format,
            outputTemplate: list
              ? playlistTemplateIn(folder, fileName)
              : suffix
                ? suffixedTemplateIn(folder, suffix, fileName)
                : outputTemplateIn(folder, fileName),
            customName: customName(fileName),
            clip: cut,
            // The original is asked for by name too, where the format has an audio stream
            // of its own: what yt-dlp takes unasked depends on the selector (see `videoFormatSelector`).
            audioLanguage: track && takesAudioLanguage(format.split("#")[0]) ? track.code : undefined,
            subtitles,
            playlist: list,
            downloadArchive: archive,
            extractors: galleryVideoExtractors(submitUrl),
            sleep: list ? playlistSleep() : undefined,
            sleepSubtitles: subtitles ? subtitleSleepSec() : undefined,
            ffmpegPath: getffmpegPath(),
            denoPath: fs.existsSync(denoPath) ? denoPath : undefined,
            idleMs: getIdleTimeoutMs(),
            cookiesFromBrowser: extras.cookiesFromBrowser,
            embedMetadata: extras.embedMetadata,
            // The form's own choice for this download; the preference where the field isn't shown.
            sponsorCut: gif ? undefined : parseSponsorCut(values.sponsorBlock ?? extras.sponsorCut),
            forceIpv4: extras.forceIpv4,
            useConfig: extras.useConfig,
          },
          list: !!list,
          noun,
          verb: "Download",
          rateCheck,
          cookiesFromBrowser: extras.cookiesFromBrowser,
          count: plan.count,
        }),
        {
          stopSignal: signal,
          onSnapshot: progressOn(toast, session, (s) => {
            session.adopt(s);
            toast.message = progressMessage(s) || toast.message;
          }),
          onStart: ({ dir }) => jobStarted(session, dir),
        },
      );
      job = { runId: started.runId, dir: started.dir };
      savedCount = started.savedCount;
      const { filePath, files, total, failure, alreadySaved = 0, blocked, more } = started.result;
      savedCount = Math.max(savedCount, files.length || (filePath ? 1 : 0));
      // `failure` with files saved, or several files: the link was a list even when
      // the form took it for one video (none of its first videos could be read).
      if (list || files.length > 1 || failure) {
        // The playlist's own folder, which yt-dlp named; a link with several lists
        // (a channel's tabs) has one for each, inside the chosen folder.
        const folders = new Set(files.map((file) => path.dirname(file)));
        const listFolder =
          folders.size === 1
            ? path.dirname(files[0])
            : (files.length === 0 && playlistFolderIn(folder, listTitle)) || folder;
        // YouTube cutting the playlist short by rate-limiting starts the cooldown.
        const notice =
          failure && isYouTube(submitUrl) && isYouTubeRateLimitError(failure)
            ? await recordYouTubeRateLimitHit({
                url: submitUrl,
                cookiesFromBrowser: extras.cookiesFromBrowser,
                video,
                error: failure,
              })
            : undefined;
        const result = playlistOutcome({
          saved: files.length,
          alreadySaved,
          total,
          failure,
          blocked,
          notice,
          noun,
          verb: "Download",
          more,
        });
        // One video and nothing else to say: the plain "Downloaded" below, with its file.
        if (!(result.ok && files.length === 1 && !failure && !more && alreadySaved === 0)) {
          toast.style = result.ok ? Toast.Style.Success : Toast.Style.Failure;
          toast.title = result.title;
          toast.message = result.message;
          toast.primaryAction =
            files.length > 0 || alreadySaved > 0
              ? { title: "Open Folder", onAction: () => open(listFolder) }
              : undefined;
          toast.secondaryAction = failure
            ? { title: "Copy Error", onAction: () => Clipboard.copy(failure) }
            : undefined;
          recorded = result.ok
            ? succeedSession(session, toast, undefined, { items: files.length, folder: listFolder }, job.runId)
            : failSession(session, toast, undefined, job.runId);
          return;
        }
      }
      toast.style = Toast.Style.Success;
      toast.title = "Downloaded";
      toast.message = filePath ? path.basename(filePath) : undefined;
      toast.primaryAction = {
        title: "Open Folder",
        onAction: () => (filePath ? showInFinder(filePath) : open(folder)),
      };
      if (filePath) {
        toast.secondaryAction = {
          title: "Copy to Clipboard",
          onAction: () => {
            Clipboard.copy({ file: filePath });
            showHUD("Copied to Clipboard");
          },
        };
      } else {
        toast.secondaryAction = undefined;
      }
      recorded = succeedSession(session, toast, filePath, undefined, job.runId);
    } catch (error) {
      if (foreignJob(error, toast, session)) {
        // Another command settled it, so it also counted the videos against the hour: this one does not.
        settledElsewhere = error instanceof SettledElsewhereError;
        return;
      }
      const { runId, dir, savedCount: saved } = error as { runId?: string; dir?: string; savedCount?: number };
      if (runId && dir) job = { runId, dir };
      // An error after the job finished (storage, right after a playlist saved files) keeps the count it reported.
      savedCount = saved ?? savedCount;
      if (interruptedToast(toast, error)) {
        recorded = failSession(session, toast, error, job?.runId);
        return;
      }
      if (!(error instanceof AbortError) && isYouTube(submitUrl) && isYouTubeRateLimitError(error)) {
        const notice = await recordYouTubeRateLimitHit({
          url: submitUrl,
          cookiesFromBrowser: extras.cookiesFromBrowser,
          video,
          error,
        });
        if (notice) {
          toast.style = Toast.Style.Failure;
          toast.title = notice.title;
          toast.message = notice.message;
          toast.primaryAction = {
            title: "Copy Error",
            onAction: () => Clipboard.copy(error instanceof Error ? error.message : String(error)),
          };
          toast.secondaryAction = undefined;
          recorded = failSession(session, toast, error, job?.runId);
          return;
        }
      }
      if (failToast(toast, error, { list: Boolean(list) })) await hintOutdatedTool(toast, "yt-dlp");
      // A stopped playlist keeps what it saved: say so, and how to get the rest.
      if (list && savedCount > 0) {
        toast.message = `${plural(savedCount, noun)} saved. Download it again for the rest: saved ones are skipped.${toast.message ? ` ${toast.message}` : ""}`;
        // Copy Error stays, behind the folder.
        toast.secondaryAction ??= toast.primaryAction;
        toast.primaryAction = { title: "Open Folder", onAction: () => open(folder) };
      }
      recorded = failSession(session, toast, error, job?.runId);
    } finally {
      if (!settledElsewhere) {
        await settleYouTubeReservation({ reservationId: rateCheck.reservationId, actualCount: savedCount });
      }
      // Last, once the entry is in the history: until then a later start would settle the job again.
      if (job && !settledElsewhere) {
        void markSettledAfter(job.dir, recorded);
      }
    }
  }

  /**
   * Record a stream that is live, or wait for one that hasn't started and record it then. The worker runs it, so it
   * goes on after the form or Raycast closes. Stop and Save keeps what was recorded; Discard Recording and Cancel
   * Waiting keep nothing. The end is worded as its history entry and notification word it.
   */
  async function runRecording(
    submitUrl: string,
    ft: "video" | "audio",
    folder: string,
    values: Form.Values,
    extras: ReturnType<typeof getVideoExtras>,
    status: "live" | "upcoming",
    stream: Video,
  ) {
    const audioFormat = String(values.audioFmt ?? prefs.audioFormat);
    const container = String(values.container ?? prefs.videoContainer);
    const quality = String(values.quality ?? prefs.videoQuality);
    const format = composeVideoFormat({ mediaType: ft, quality, container, audioFormat });
    // Downloads that finished while no command was open count first, in the hour and among the recordings.
    await settleOnStart();
    // A wait counts as a recording; one being saved doesn't (it no longer records).
    const limit = liveRecordingsLimit();
    if (limit !== undefined && (await runningRecordings(jobEnv())).length >= limit) {
      await showToast({
        style: Toast.Style.Failure,
        title: LIVE_TEXT.alreadyRecording,
        message: alreadyRecordingMessage(limit),
        primaryAction: { title: "Open Download History", onAction: () => openCommand("history") },
      });
      return;
    }
    // A recording, or a wait for one, is one download of the hour, reserved and held as a video's is.
    const rateCheck = await reserveYouTubeDownload({
      url: submitUrl,
      cookiesFromBrowser: extras.cookiesFromBrowser,
      count: 1,
      upTo: false,
      video: stream,
    });
    if (!rateCheck.allowed) {
      await showToast({ style: Toast.Style.Failure, title: rateCheck.title, message: rateCheck.message });
      return;
    }
    const parts = recordingParts({
      url: submitUrl,
      folder,
      status,
      audio: ft === "audio",
      container,
      audioFormat,
      fromStart: Boolean(values.fromStart),
      partMinutes: Number(values.partMinutes ?? partMinutes),
      maxSeconds: liveMaxSeconds(),
      ffmpegPath: getffmpegPath(),
      title: stream.title,
      startedAt: new Date(),
      fileName: forMedia(extras.fileName, ft === "audio"),
    });
    // The soundtrack picked, where the stream offers several.
    const track = soundtrack(values.audioLanguage ?? language);
    const audioLanguage = track && takesAudioLanguage(format.split("#")[0]) ? track.code : undefined;
    const dub = track && !track.original && audioLanguage ? track : undefined;
    const formatLabel = [
      ft === "audio" ? formatTitle(audioFormat) : `${QUALITY_TITLE[quality] ?? "Best"} · ${formatTitle(container)}`,
      parts.live.fromStart ? "From the Start" : undefined,
      parts.live.segmentSeconds ? `${parts.live.segmentSeconds / 60} min per part` : undefined,
      dub ? `Audio: ${dub.title}` : undefined,
    ]
      .filter(Boolean)
      .join(" · ");
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: status === "upcoming" ? LIVE_TEXT.waitingToast : LIVE_TEXT.recordingToast,
    });
    const session = openSession(
      { kind: ft, url: submitUrl, folder, format: formatLabel, live: { phase: parts.phase } },
      true,
    );
    // Two stops, not one: the view's Stop and Save must save, its Discard Recording must not.
    const stops = recordingControls({
      toast,
      phase: parts.phase,
      snapshot: session.getSnapshot,
      adopt: (s) => (shownToast.current === toast ? adoptSnapshot(session, toast, s) : session.adopt(s)),
    });
    session.onStop(stops.stop);
    showsProgressOf(toast);
    const denoPath = getDenoPath();
    let job: { runId: string; dir: string } | undefined;
    let savedCount = 0;
    let settledElsewhere = false;
    let recorded: Promise<boolean> | undefined;
    let failure: unknown;
    try {
      try {
        const started = await runVideoJob(
          jobEnv(),
          videoJob({
            init: session.getSnapshot(),
            binaryPath: getytdlPath(),
            options: {
              url: submitUrl,
              format,
              outputTemplate: parts.outputTemplate,
              audioLanguage,
              extractors: galleryVideoExtractors(submitUrl),
              ffmpegPath: getffmpegPath(),
              denoPath: fs.existsSync(denoPath) ? denoPath : undefined,
              idleMs: getIdleTimeoutMs(),
              cookiesFromBrowser: extras.cookiesFromBrowser,
              forceIpv4: extras.forceIpv4,
              useConfig: extras.useConfig,
              live: parts.live,
            },
            live: parts.spec,
            list: false,
            noun: ft === "audio" ? "file" : "video",
            verb: "Download",
            rateCheck,
            cookiesFromBrowser: extras.cookiesFromBrowser,
            count: 1,
          }),
          {
            stopSignal: stops.cancel,
            finishSignal: stops.finish,
            onSnapshot: stops.onSnapshot,
            onStart: () => {
              starting.current = null;
            },
          },
        );
        job = { runId: started.runId, dir: started.dir };
        savedCount = Math.max(started.savedCount, started.result.filePath ? 1 : 0);
      } catch (error) {
        if (foreignJob(error, toast, session)) {
          // Another command settled it, so it also counted it against the hour: this one does not.
          settledElsewhere = error instanceof SettledElsewhereError;
          return;
        }
        job = jobOf(error);
        savedCount = (error as { savedCount?: number }).savedCount ?? 0;
        failure = error;
      }
      const ended = job ? await recordingOutcome(job.dir, extras.cookiesFromBrowser) : undefined;
      if (ended) {
        // Against the hour as the settle step counts it: a recording that began counts, a wait that never did not.
        savedCount = ended.counted;
        paintRecordingOutcome(toast, ended.outcome, folder);
        finishSession(session, ended.outcome, ended.finishedAt);
        recorded = recordDownload(entryFromSnapshot(session.getSnapshot(), job?.runId));
      } else {
        // Nothing the job wrote to read: it never started, or its result is gone. The error says what happened.
        if (!interruptedToast(toast, failure)) failToast(toast, failure);
        recorded = failSession(session, toast, failure, job?.runId);
      }
    } finally {
      if (!settledElsewhere) {
        await settleYouTubeReservation({
          reservationId: rateCheck.reservationId,
          actualCount: Math.min(1, savedCount),
        });
      }
      // Last, once the entry is in the history: until then a later start would settle the job again.
      if (job && !settledElsewhere) void markSettledAfter(job.dir, recorded);
    }
  }

  /**
   * Put the direct URL of what a download would fetch now on the clipboard: the form's choice (Quality and Container,
   * Exact Format, Audio, the soundtrack), with a download's cookies and settings. One request to the site, as
   * reading the details is; nothing is downloaded, reserved, counted or recorded, and the URLs go nowhere but the
   * clipboard.
   */
  async function copyMediaUrl(values: Form.Values) {
    if (copyingMediaUrl.current || !mediaUrlOffered || !video) return;
    if (linkChanged(normalizeUrl(String(values.url ?? "").trim()))) return;
    const link = normalizeUrl(url);
    const extras = getVideoExtras(link);
    if (extras.cookieWarning) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Cookies from Browser",
        message: extras.cookieWarning,
        primaryAction: { title: "Open Extension Preferences", onAction: openExtensionPreferences },
      });
      return;
    }
    const { format } = selectedFormat(filetype, values);
    const track = soundtrack(values.audioLanguage ?? language);
    const withLanguage = track && takesAudioLanguage(format.split("#")[0]);
    if (track && !track.original && !withLanguage) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Audio Language",
        message: `This exact format has its own soundtrack, so it can't be ${track.title}. Set Exact Format to Auto, or pick a format without sound.`,
      });
      return;
    }
    copyingMediaUrl.current = true;
    const controller = new AbortController();
    mediaUrlAbortable.current = controller;
    try {
      // A site that is refusing requests is not asked again, as for the details.
      if (isYouTube(link)) {
        const cooldown = await checkYouTubeCooldown({ url: link, cookiesFromBrowser: extras.cookiesFromBrowser });
        if (cooldown.blocked) {
          await showToast({ style: Toast.Style.Failure, title: cooldown.title, message: cooldown.message });
          return;
        }
      }
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Reading Media URL",
        primaryAction: { title: "Stop", onAction: () => controller.abort() },
      });
      const denoPath = getDenoPath();
      try {
        const urls = await fetchMediaUrls(getytdlPath(), {
          url: link,
          format,
          audioLanguage: withLanguage ? track.code : undefined,
          ffmpegPath: getffmpegPath(),
          denoPath: fs.existsSync(denoPath) ? denoPath : undefined,
          cookiesFromBrowser: extras.cookiesFromBrowser,
          loginIfRefused: extras.loginIfRefused,
          forceIpv4: extras.forceIpv4,
          extractors: galleryVideoExtractors(link),
          useConfig: extras.useConfig,
          timeoutMs: getIdleTimeoutMs(),
          signal: controller.signal,
        });
        await copyMediaUrls(urls);
        const said = mediaUrlCopied(urls.length);
        toast.style = Toast.Style.Success;
        toast.title = said.title;
        toast.message = said.message;
        toast.primaryAction = undefined;
      } catch (error) {
        toast.primaryAction = undefined;
        toast.style = Toast.Style.Failure;
        if (error instanceof AbortError) {
          toast.title = "Cancelled";
          toast.message = undefined;
          return;
        }
        // The error names no media URL (see `fetchMediaUrls`). A block starts YouTube's cooldown, as a probe's does.
        const message = error instanceof Error ? error.message : String(error);
        const notice =
          isYouTube(link) && isYouTubeRateLimitError(error)
            ? await recordYouTubeRateLimitHit({
                url: link,
                cookiesFromBrowser: extras.cookiesFromBrowser,
                video,
                error,
              })
            : undefined;
        toast.title = notice?.title ?? "Couldn't Copy Media URL";
        toast.message =
          notice?.message ??
          (isSiteBlock(message) ? SITE_BLOCK_MESSAGE : errorSummary(message, 300, { videoSite: source === "video" }));
      }
    } finally {
      copyingMediaUrl.current = false;
      if (mediaUrlAbortable.current === controller) mediaUrlAbortable.current = null;
    }
  }

  return (
    <Form
      isLoading={metaLoading || postPending || (playlistLink && listLoading)}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={Icon.Download}
            title={
              missingTool ? "Review Required Tools" : liveLink && recording ? liveSubmitTitle(liveLink) : "Download"
            }
            onSubmit={handleSubmit}
          />
          <ActionPanel.Section>
            {metaReady && video && (
              <Action.Push
                icon={Icon.Eye}
                title="Preview Media"
                shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
                target={<MediaPreview video={video} url={normalizeUrl(url)} />}
              />
            )}
            {galleryPickOffered && (
              <Action.SubmitForm
                icon={Icon.CheckList}
                title="Pick Items…"
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "i" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "i" },
                }}
                onSubmit={pickGalleryItems}
              />
            )}
            {mediaUrlOffered && (
              <Action.SubmitForm
                icon={Icon.Link}
                title="Copy Media URL"
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "m" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "m" },
                }}
                onSubmit={copyMediaUrl}
              />
            )}
            {validUrl && filetype === "website" && (
              <Action
                icon={Icon.Clipboard}
                title="Copy Page as Markdown"
                shortcut={Keyboard.Shortcut.Common.Copy}
                onAction={() => copyPageAsMarkdown(normalizeUrl(url))}
              />
            )}
            {validUrl && <ChatAboutLinkAction url={normalizeUrl(url)} />}
            {followable && (
              <Action
                icon={Icon.Bell}
                title={isYouTubePlaylistUrl(followable) ? "Follow This Playlist…" : "Follow This Channel…"}
                onAction={() => openCommand("following", { url: followable })}
              />
            )}
            <Action.Push
              icon={Icon.Clock}
              title="Show Download History"
              shortcut={HISTORY_SHORTCUT}
              target={<DownloadHistory />}
            />
            {backgroundLine && (
              <Action
                icon={Icon.Download}
                title="Show Running Downloads"
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "r" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "r" },
                }}
                onAction={() => openCommand("history")}
              />
            )}
            {validUrl && (
              <Action.OpenInBrowser
                title="Open URL in Browser"
                url={normalizeUrl(url)}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
            )}
            <Action
              icon={Icon.Folder}
              title="Open Download Folder"
              onAction={() => open(selectedFolder[0] ?? (toMarkdownFolder ? markdownPath : downloadPath))}
            />
            <Action.Push icon={Icon.List} title="Download Several Links…" target={<BatchView />} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.Push
              icon={Icon.Hammer}
              title="Update Libraries"
              // A shortcut, since this last section sits below the fold of the action panel.
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "u" },
                Windows: { modifiers: ["ctrl", "shift"], key: "u" },
              }}
              target={<Updater />}
            />
            <Action.Push icon={Icon.Heartbeat} title="Check Tools" target={<Doctor />} />
            <Action.OpenInBrowser icon={Icon.Info} title="About This Extension" url={ABOUT_URL} />
          </ActionPanel.Section>
        </ActionPanel>
      }
      searchBarAccessory={<Form.LinkAccessory text="Supported Sites" target={SUPPORTED_SITES_URL} />}
    >
      <Form.Description title={statusLabel} text={statusText} />
      {detailsText && <Form.Description title="Details" text={detailsText} />}
      {budgetText && <Form.Description title="Limit" text={budgetText} />}
      {validUrl && liveLink && video && (
        <Form.Description title="Live" text={liveStatusText(liveLink, scheduledStart(video))} />
      )}
      {recording && <Form.Description title="Length" text={liveLimitText(maxLiveSeconds)} />}
      {localTranscriptLine && <Form.Description title="Transcript" text={localTranscriptLine} />}
      {backgroundLine && <Form.Description title="Background" text={backgroundLine} />}
      <Form.TextField
        id="url"
        title="URL"
        autoFocus
        value={url}
        error={urlError}
        // Trimmed, so a pasted link's trailing space or newline doesn't make it invalid.
        onChange={(value) => {
          const next = value.trim();
          // A clip belongs to the video it was typed for, video numbers to their playlist.
          if (next !== url) {
            setClipText("");
            setSaveAsGif(false);
            setPartMinutes("0");
            setVideoNumbersText("");
            setExactFormat("auto");
            setCodec("auto");
            setAudioLanguage("");
            setGalleryMedia("all");
          }
          setUrl(next);
        }}
        placeholder="https://www.youtube.com/watch?v=ykaj0pS4A1A"
      />
      {validUrl && (
        <>
          <Form.Dropdown
            id="filetype"
            title="Filetype"
            value={filetype}
            info={filetypeInfo}
            onChange={(next) => {
              // Only a real pick counts: if Raycast reports the type shown for a new
              // link (Image for Pinterest), the user's own choice must stay, so
              // pasting a video link again brings their Audio back.
              if (next === filetype) return;
              setSaveAsGif(false);
              stopWaiting();
              setFiletype(next as Filetype);
              setFiletypeTouched(true);
            }}
          >
            {filetypeOptions.map((ft) => (
              <Form.Dropdown.Item key={ft} value={ft} title={FILETYPE_TITLE[ft]} icon={FILETYPE_ICON[ft]} />
            ))}
          </Form.Dropdown>

          {galleryPickOffered && (
            <Form.Dropdown
              id="galleryMedia"
              title="Gallery Media"
              value={galleryMedia}
              onChange={(value) => setGalleryMedia(value as GalleryMedia)}
              info={`Download and Pick Items filter the first ${galleryPickLimit()} files by type. Filtering lists the gallery first and skips linked galleries.`}
            >
              <Form.Dropdown.Item value="all" title="All Files" />
              <Form.Dropdown.Item value="image" title="Images Only" />
              <Form.Dropdown.Item value="video" title="Videos Only" />
            </Form.Dropdown>
          )}
          {gifOffered && (
            <Form.Checkbox
              id="saveAsGif"
              title="Animation"
              label="Save as GIF"
              value={saveAsGif}
              onChange={setSaveAsGif}
              info="A silent loop, up to 480 pixels on the longer side at 10 fps. Use Clip to pick a short section."
            />
          )}
          {filetype === "video" && !gifSelected && (
            <>
              <Form.Dropdown
                id="quality"
                title="Quality"
                value={quality}
                onChange={setQuality}
                info={
                  estimates
                    ? "Resolution and size of what each choice downloads, estimated from the formats the site lists."
                    : undefined
                }
              >
                {QUALITY_VALUES.map((q) => (
                  <Form.Dropdown.Item
                    key={q}
                    value={q}
                    title={qualityTitle(q, estimates?.[q])}
                    icon={q === "best" ? Icon.Star : q === "smallest" ? Icon.ArrowDown : Icon.Monitor}
                  />
                ))}
              </Form.Dropdown>
              <Form.Dropdown
                id="container"
                title="Container"
                value={container}
                onChange={(next) => {
                  setContainer(next);
                  if (!videoCodecs(next).some(({ value }) => value === codec)) setCodec("auto");
                }}
                info="On Auto, MP4 prefers H.264 for QuickTime, WebM prefers WebM streams, and MKV accepts any codec."
              >
                <Form.Dropdown.Item value="mp4" title="MP4" />
                <Form.Dropdown.Item value="mkv" title="MKV" />
                <Form.Dropdown.Item value="webm" title="WebM" />
              </Form.Dropdown>
              {!recording && (
                <Form.Dropdown
                  id="codec"
                  title="Preferred Codec"
                  value={preferred?.value ?? "auto"}
                  onChange={setCodec}
                  info="Prefer this video codec within the selected quality limit. Falls back to Auto without re-encoding. Exact Format overrides this choice."
                >
                  <Form.Dropdown.Item value="auto" title="Auto" />
                  {codecs.map((choice) => (
                    <Form.Dropdown.Item key={choice.value} value={choice.value} title={choice.title} />
                  ))}
                </Form.Dropdown>
              )}
              {prefs.exactFormatSelection && !asPlaylist && !recording && (
                <Form.Dropdown
                  id="exactFormat"
                  title="Exact Format"
                  value={formats.some((item) => getFormatValue(item) === exactFormat) ? exactFormat : "auto"}
                  onChange={setExactFormat}
                >
                  <Form.Dropdown.Item value="auto" title="Auto — use Quality, Container and Preferred Codec" />
                  {formats.map((f) => (
                    <Form.Dropdown.Item key={f.format_id} value={getFormatValue(f)} title={getFormatTitle(f)} />
                  ))}
                </Form.Dropdown>
              )}
              {/* Not with a clip: the captions would keep the whole video's timing. */}
              {tracks.length > 0 && !asPlaylist && !clip && !recording && (
                <Form.Dropdown
                  id="subtitles"
                  // A new link starts at None: its tracks are its own.
                  key={`subtitles-${url}`}
                  title="Subtitles"
                  defaultValue="none"
                  info="Captions this video has. In the Video puts them inside the file, to switch on in the player. As a File saves an .srt next to it."
                >
                  <Form.Dropdown.Item value="none" title="None" />
                  <Form.Dropdown.Section title="In the Video">
                    {tracks.map((track) => (
                      <Form.Dropdown.Item
                        key={subtitleValue(track, true)}
                        value={subtitleValue(track, true)}
                        title={track.title}
                        icon={Icon.SpeechBubble}
                      />
                    ))}
                  </Form.Dropdown.Section>
                  <Form.Dropdown.Section title="As a File (.srt)">
                    {tracks.map((track) => (
                      <Form.Dropdown.Item
                        key={subtitleValue(track, false)}
                        value={subtitleValue(track, false)}
                        title={track.title}
                        icon={Icon.Document}
                      />
                    ))}
                  </Form.Dropdown.Section>
                </Form.Dropdown>
              )}
            </>
          )}

          {filetype === "audio" && (
            <Form.Dropdown
              id="audioFmt"
              // By the address: what the tools find out about the link must not put a picked format back.
              key={`audioFmt-${detected}`}
              title="Format"
              defaultValue={prefs.audioFormat}
              info="MP3 plays everywhere but is re-encoded. M4A and Opus keep the site's original audio when it already comes in that format. FLAC and WAV are for editing: bigger files, never better sound than the site's own audio."
            >
              <Form.Dropdown.Item value="mp3" title="MP3" />
              <Form.Dropdown.Item value="m4a" title="M4A" />
              <Form.Dropdown.Item value="opus" title="Opus" />
              <Form.Dropdown.Item value="flac" title="FLAC" />
              <Form.Dropdown.Item value="wav" title="WAV" />
            </Form.Dropdown>
          )}

          {mediaFiletype && !gifSelected && !asPlaylist && soundtracks.length > 1 && (
            <Form.Dropdown
              id="audioLanguage"
              // A new link starts at its own original soundtrack.
              key={`audioLanguage-${url}`}
              title="Audio Language"
              value={language}
              onChange={setAudioLanguage}
              info="This video has more than one soundtrack. A dubbed one is saved under its own file name."
            >
              {soundtracks.map((s) => (
                <Form.Dropdown.Item
                  key={s.code}
                  value={s.code}
                  title={s.original ? `${s.title} (original)` : s.title}
                />
              ))}
            </Form.Dropdown>
          )}

          {mediaFiletype && !recording && (!asPlaylist || !!clipText.trim()) && (
            <Form.TextField
              id="clip"
              title="Clip"
              value={clipText}
              onChange={setClipText}
              error={clipError}
              placeholder="1:30-2:45 — empty for the whole video"
              info={CLIP_INFO}
            />
          )}

          {/* Not with a clip: SponsorBlock's times are the whole video's. */}
          {mediaFiletype && !gifSelected && isYouTube(url) && !clip && !recording && (
            <Form.Dropdown
              id="sponsorBlock"
              title="SponsorBlock"
              defaultValue={parseSponsorCut(prefs.videoSponsorBlock)}
              info={SPONSORBLOCK_INFO}
            >
              {SPONSOR_CUTS.map((cut) => (
                <Form.Dropdown.Item key={cut.value} value={cut.value} title={cut.title} />
              ))}
            </Form.Dropdown>
          )}

          {recording && filetype === "video" && (
            <Form.Dropdown
              id="partMinutes"
              title="Save Live Video"
              value={partMinutes}
              onChange={setPartMinutes}
              info="Record from now into numbered videos in one folder. Cuts follow keyframes. Stop and Save keeps the last, shorter part. The length limit applies to the whole recording."
            >
              <Form.Dropdown.Item value="0" title="One File" />
              {LIVE_PART_MINUTES.map((minutes) => (
                <Form.Dropdown.Item key={minutes} value={String(minutes)} title={`Every ${minutes} Minutes`} />
              ))}
            </Form.Dropdown>
          )}

          {recording && (filetype !== "video" || partMinutes === "0") && offersFromStart(url) && (
            <Form.Checkbox
              id="fromStart"
              // A new link starts from now.
              key={`fromStart-${url}`}
              title="From the Start"
              label="Record from the beginning of the stream"
              defaultValue={false}
              info={LIVE_TEXT.fromStartInfo}
            />
          )}

          {asPlaylist && listReady && playlist && playlist.entries.length > 0 && (
            <Form.TagPicker
              id="playlistItems"
              // A new link starts with nothing picked.
              key={`playlist-${url}`}
              title="Videos"
              placeholder={
                // With numbers typed below, say what will download instead of "All videos".
                typedVideos.length > 0
                  ? `${describeVideoNumbers(typedVideos)} (Video Numbers)`
                  : maxPlaylistForForm && (playlist.truncated || playlist.entries.length > maxPlaylistForForm)
                    ? `Up to ${maxPlaylistForForm} of ${playlist.truncated ? `${playlistPickLimit()}+` : playlist.entries.length} videos`
                    : `All ${playlist.truncated ? "" : `${playlist.entries.length} `}videos`
              }
              info={
                maxPlaylistForForm
                  ? `Leave empty for the next ${maxPlaylistForForm} that aren't saved yet, or pick up to ${maxPlaylistForForm} ${filetype === "audio" ? "tracks" : "videos"} per download.${playlist.truncated ? ` Only the first ${playlistPickLimit()} are listed; type later ones in Video Numbers.` : ""}`
                  : `Leave empty to download the whole playlist, or pick the videos you want.${playlist.truncated ? ` Only the first ${playlistPickLimit()} are listed; type later ones in Video Numbers.` : ""}`
              }
            >
              {playlist.entries.map((entry) => (
                <Form.TagPicker.Item
                  key={entry.index}
                  value={String(entry.index)}
                  title={`${entry.index}. ${entry.title}${entry.duration ? ` (${formatClock(entry.duration)})` : ""}`}
                />
              ))}
            </Form.TagPicker>
          )}
          {asPlaylist && listReady && playlist && playlist.entries.length > 0 && (
            <Form.TextField
              id="videoNumbers"
              title="Video Numbers"
              value={videoNumbersText}
              onChange={setVideoNumbersText}
              error={videoNumbersError}
              placeholder="533-552, 700, 600- … — or pick above"
              info={`The playlist's videos by number: a range like 533-618 (or 533–618, 533..618, 533 to 618), single numbers, 600- or 600+ for the rest, -50 from the start. Counts from 1, like the list above${playlistTotal ? ` (${playlistTotal} videos)` : ""}, and reaches past the videos it shows. Used together with any picked above${maxPlaylistForForm ? `, up to ${maxPlaylistForForm} per download` : ""}.`}
            />
          )}
          {asPlaylist && listReady && playlist?.lists && (
            <Form.Description
              title="Videos"
              text={
                allowChannelDownload()
                  ? `This link holds ${playlist.lists.length} lists (${playlist.lists.slice(0, 4).join(", ")}${playlist.lists.length > 4 ? "…" : ""}), and all of them will be downloaded. To pick single videos, paste one list's own link — a channel's Videos tab, say.`
                  : "This is a whole channel. Followed Channels downloads it step by step, and can keep downloading what's new: choose Follow This Channel in the actions. For single videos, paste a link to one, or to one of the channel's tabs (Videos, say)."
              }
            />
          )}
          {asPlaylist && listReady && !playlist && (
            <Form.Description
              title="Videos"
              text={
                maxPlaylistForForm
                  ? `Couldn't list this playlist's videos, so up to ${maxPlaylistForForm} that aren't saved yet will be downloaded.`
                  : "Couldn't list this playlist's videos, so all of them will be downloaded."
              }
            />
          )}

          {filetype === "website" && (
            <Form.Dropdown
              id="saveMode"
              title="Save Mode"
              value={saveMode}
              onChange={setSaveMode}
              info="Complete and Lightweight keep the page as one .html file. Markdown keeps the article's text, links and images as a .md file — for notes apps such as Obsidian."
            >
              <Form.Dropdown.Item value="complete" title="Complete (embed everything)" />
              <Form.Dropdown.Item value="lightweight" title="Lightweight (no JavaScript)" />
              <Form.Dropdown.Item value="markdown" title="Markdown (article text)" />
            </Form.Dropdown>
          )}
          {filetype === "website" && isMarkdownMode(saveMode) && (
            <Form.Checkbox
              id="localImages"
              title="Images"
              label="Save images next to the file"
              defaultValue={prefs.markdownImages}
              info="Downloads the article's images into an assets folder beside the .md file, so the note works offline. Off: images stay links to the web."
            />
          )}
          {filetype === "website" && (
            <Form.Checkbox
              id="linkedFiles"
              title="Linked Files"
              label="Also download the files this page links to"
              value={withLinked}
              onChange={setWithLinked}
              info="Downloads the PDFs, slides, archives and other files the page links to on its own site into an assets folder beside the saved page. In a Markdown note, the links then point at the copies."
            />
          )}
          {wantLinked && linkedReady && linkedFiles && linkedFiles.length > 0 && (
            <Form.TagPicker
              id="linkedFileItems"
              // A new link starts with nothing picked.
              key={`linked-${url}`}
              title="Files"
              placeholder={`All ${plural(linkedFiles.length, "file")}`}
              info="Leave empty to download all of them, or pick the ones you want."
            >
              {linkedFiles.map((file) => (
                <Form.TagPicker.Item key={file.url} value={file.url} title={linkedFileTitle(file)} />
              ))}
            </Form.TagPicker>
          )}
          {wantLinked && !linkedReady && <Form.Description title="Files" text="Looking for linked files…" />}
          {wantLinked && linkedReady && linkedFiles?.length === 0 && (
            <Form.Description title="Files" text="This page links to no files on its own site." />
          )}
          {wantLinked && linkedReady && !linkedFiles && (
            <Form.Description
              title="Files"
              text="Couldn't read the page to list its files. They are looked for again when the page is saved."
            />
          )}

          <Form.FilePicker
            id="destination"
            // Markdown notes have a folder of their own (Webpage: Markdown Folder), when one is set.
            key={toMarkdownFolder ? "destination-markdown" : "destination"}
            title="Folder"
            allowMultipleSelection={false}
            canChooseDirectories
            canChooseFiles={false}
            value={selectedFolder}
            onChange={toMarkdownFolder ? setNoteDestination : setDestination}
          />
        </>
      )}
    </Form>
  );
}
