import {
  getFormatValue,
  getVideoFormats,
  downloadPath,
  forceIpv4,
  getIdleTimeoutMs,
  getytdlPath,
  getffmpegPath,
  getffprobePath,
  getDenoPath,
  sanitizeVideoTitle,
} from "../utils.js";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { LiveStreamError, fetchVideoInfo, isLiveStream, isPlaylistProbe, outputTemplateIn } from "../lib/ytdlp.js";
import { isUpcomingStreamError } from "../lib/live.js";
import { LIVE_TEXT, liveStatusOf } from "../lib/live-form.js";
import { AlreadyRunningError, PausedJobError, SettledElsewhereError, runVideoJob } from "../lib/jobs/client.js";
import { alreadyToolText, pausedToolText } from "../lib/jobs/queue-view.js";
import { jobEnv, settleOnStart } from "../lib/jobs/env.js";
import { settledOutcome } from "../lib/jobs/settle.js";
import { markSettledAfter, videoJob } from "../lib/jobs/video-job.js";
import { getConfig, getVideoExtras } from "../lib/config.js";
import { customName, forMedia } from "../lib/file-name.js";
import { composeVideoFormat } from "../lib/video-format.js";
import {
  detectSource,
  galleryMayHaveVideo,
  galleryVideoExtractors,
  isGallerySiteVideo,
  isPhotoPost,
  isSpotify,
  isYouTube,
  SPOTIFY_UNSUPPORTED,
} from "../lib/detect.js";
import {
  checkYouTubeCooldown,
  isYouTubeRateLimitError,
  recordYouTubeRateLimitHit,
  releaseYouTubeHold,
  reserveYouTubeDownload,
  settleYouTubeReservation,
} from "../lib/rate-limit.js";
import { isValidUrl, normalizeUrl } from "../lib/url.js";
import { isSingleVideo } from "../lib/filetype.js";
import { recordDownload } from "../lib/history.js";
import { assertPublicHost } from "../lib/safe-fetch.js";
import { Tool } from "@raycast/api";
import { runtimeFor } from "../lib/tool-setup.js";
import { requireDestination } from "../lib/destination.js";
import { errorSummary, isNoMediaError } from "../lib/run.js";
import { isSiteBlock } from "../lib/site-block.js";
import { flushMenuBarRefresh } from "../lib/menu-bar-refresh.js";

type Input = {
  /**
   * The URL of the video to download.
   */
  url: string;
  /**
   * What to save. Leave it out, or pass "video", for the video itself. To save
   * only the sound, pass the audio format asked for: "mp3", "m4a", "opus",
   * "flac" or "wav" ("mp3" when audio is asked for without a format).
   */
  format?: "video" | "mp3" | "m4a" | "opus" | "flac" | "wav";
};

const AUDIO_FORMATS = ["mp3", "m4a", "opus", "flac", "wav"];

/** What a gallery site's link without a video of its own is told: its pictures have their own tool. */
const NO_GALLERY_VIDEO =
  "This link has no video of its own to download: it may be photos, an album, or a post that links a video on another site. For its images use download-images; for a linked video, pass that video's own link.";

/** The same for a post on a video site (X, TikTok, Facebook) that has no video. */
const NO_POST_VIDEO = "There's no video in this post. For its images use download-images.";

/** The audio format the model asked for, or undefined for a video. The value is the model's, so only a known one counts. */
function audioFormatOf(format: unknown): string | undefined {
  const value = typeof format === "string" ? format.trim().toLowerCase() : "";
  return AUDIO_FORMATS.includes(value) ? value : undefined;
}

/** A download writes a file the user didn't pick in a form: ask first, and say what and where. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const audio = audioFormatOf(input.format);
  return {
    message: audio ? `Download this link's audio as ${audio.toUpperCase()}?` : "Download this video?",
    info: [
      { name: "Link", value: String(input.url ?? "") },
      { name: "Folder", value: downloadPath },
    ],
  };
};

export default async function tool(input: Input) {
  try {
    return await run(input);
  } finally {
    // The download it started may have ended a moment ago: the menu bar's last refresh is launched before the tool ends.
    await flushMenuBarRefresh();
  }
}

async function run(input: Input) {
  // This tool only does video and its audio (yt-dlp). A link on a gallery site
  // is asked about first, since a Reddit or Instagram post can be a video; one
  // that isn't goes to download-images instead of failing with yt-dlp's raw
  // "No video formats found". Sites it doesn't recognize are tried through
  // yt-dlp's site extractors, which cover far more than the known list — but
  // not its generic page reader (see `knownSitesOnly`).
  // The model supplies this value, so check it like the commands do: only a
  // real http(s) URL may reach yt-dlp, never something it would read as an
  // option (a prompt-injected "--batch-file=…").
  if (typeof input.url !== "string" || !isValidUrl(input.url.trim())) {
    throw new Error("Invalid URL — provide an http(s) video URL.");
  }
  const url = normalizeUrl(input.url.trim());
  const startedAt = Date.now();
  const source = detectSource(url);
  if (isSpotify(url)) throw new Error(SPOTIFY_UNSUPPORTED);
  if (source === "gallery" && !galleryMayHaveVideo(url)) throw new Error(NO_GALLERY_VIDEO);
  // A prompt-injected link could point yt-dlp at the router or cloud metadata
  // and save the answer to the download folder; read-link refuses those too.
  await assertPublicHost(url, { action: "download" });

  const ytdlPath = getytdlPath();
  const ffmpegPath = getffmpegPath();
  const ffprobePath = getffprobePath();

  // Validate executables exist
  if (!fs.existsSync(ytdlPath)) {
    throw new Error("yt-dlp is not installed. Open The Downloader → Check Tools → yt-dlp.");
  }
  if (!fs.existsSync(ffmpegPath)) {
    throw new Error("ffmpeg is not installed. Open The Downloader → Check Tools → ffmpeg.");
  }
  if (!fs.existsSync(ffprobePath)) {
    throw new Error("ffprobe is not installed. Open The Downloader → Check Tools → ffprobe.");
  }
  const deno = runtimeFor(url, getDenoPath());

  // The login the Download command would use for this link: the browser under
  // Cookies from Browser, with Video: Browser Cookies on or on a gallery site.
  const extras = getVideoExtras(url);
  if (extras.cookieWarning) throw new Error(`Cookies from Browser: ${extras.cookieWarning}`);
  const { cookiesFromBrowser } = extras;
  // A gallery site's video is read by that site's own extractors (see `galleryVideoExtractors`).
  const extractors = galleryVideoExtractors(url);

  // Check for an active YouTube cooldown before fetching metadata so retries don't keep hitting bot checks.
  const cooldown = await checkYouTubeCooldown({ url, cookiesFromBrowser });
  if (cooldown.blocked) {
    throw new Error(`${cooldown.title}: ${cooldown.message}`);
  }

  // Get video info and available formats. Cap the metadata fetch so a wedged
  // extractor can't hang the agent turn indefinitely.
  let video: Awaited<ReturnType<typeof fetchVideoInfo>>;
  try {
    video = await fetchVideoInfo(ytdlPath, url, forceIpv4, deno, {
      timeoutMs: getIdleTimeoutMs(),
      knownSitesOnly: true,
      extractors,
      cookiesFromBrowser,
      loginIfRefused: extras.loginIfRefused,
      useConfig: extras.useConfig,
    });
  } catch (error) {
    if (isYouTube(url) && isYouTubeRateLimitError(error)) {
      const notice = await recordYouTubeRateLimitHit({ url, cookiesFromBrowser, error });
      if (notice) throw new Error(`${notice.title}: ${notice.message}`);
    }
    // A photo, an album or a post that only links a video elsewhere: nothing for yt-dlp.
    const message = error instanceof Error ? error.message : String(error);
    // A stream that hasn't started is refused as a live one is.
    if (isUpcomingStreamError(message)) throw new LiveStreamError(LIVE_TEXT.toolRefusal);
    if (source === "gallery" && !isSiteBlock(message) && isNoMediaError(message)) throw new Error(NO_GALLERY_VIDEO);
    if (isPhotoPost(url) && !isSiteBlock(message) && isNoMediaError(message, true)) throw new Error(NO_POST_VIDEO);
    throw new Error(errorSummary(message, 500, { videoSite: source === "video" }));
  }
  if (source === "gallery" && !(isSingleVideo(video) && isGallerySiteVideo(url, video.extractor_key))) {
    throw new Error(NO_GALLERY_VIDEO);
  }

  // A live stream is recorded by the Download command: a recording has no end this tool could wait for.
  if (isLiveStream(video)) {
    throw new LiveStreamError(
      liveStatusOf(video) === "ended" ? `${LIVE_TEXT.endedTitle}. ${LIVE_TEXT.endedMessage}` : LIVE_TEXT.toolRefusal,
    );
  }

  // The question asked before this was about one video. A playlist or channel
  // link reads as its first video above, but the download would take every
  // video of it: hundreds of files nobody agreed to.
  if (isPlaylistProbe(video)) {
    throw new Error(
      "This link is a playlist or channel, and this tool downloads one video at a time. Ask for one video's own link, or use the Download command, which lists the playlist's videos to choose from.",
    );
  }

  // The best video stream (best-first), plus the best audio when it has none,
  // in its own container — or the saved defaults when the site lists no video
  // formats. The shared runner (like the Download form) keeps `--no-playlist`
  // in step with the metadata fetch, remuxes instead of re-encoding, falls back
  // to mkv when WebM can't hold the streams, and reports the saved file.
  // Asked for audio: the best audio stream, converted to that format.
  const audioFormat = audioFormatOf(input.format);
  const bestFormat = audioFormat ? undefined : getVideoFormats(video)[0];
  const config = getConfig();
  const format = bestFormat
    ? getFormatValue(bestFormat)
    : composeVideoFormat({
        mediaType: audioFormat ? "audio" : "video",
        quality: config.videoQuality,
        container: config.videoContainer,
        audioFormat: audioFormat ?? config.audioFormat,
      });

  // Reserve a YouTube hourly slot before spawning yt-dlp, for the session these cookies make.
  await requireDestination(downloadPath, bestFormat?.filesize ?? bestFormat?.filesize_approx);
  // Downloads that finished while no command was open count in the hour first.
  await settleOnStart();
  const rateCheck = await reserveYouTubeDownload({ url, cookiesFromBrowser, count: 1, video });
  if (!rateCheck.allowed) {
    throw new Error(`${rateCheck.title}: ${rateCheck.message}`);
  }

  const kind = audioFormat ? "audio" : "video";
  const title = sanitizeVideoTitle(video.title);
  // What the history shows as the format. It also tells two downloads of this link apart, so a video the site lists
  // no formats for is named by the saved defaults it is downloaded with.
  const formatLabel = audioFormat
    ? audioFormat.toUpperCase()
    : bestFormat
      ? `${bestFormat.resolution} · ${bestFormat.ext.toUpperCase()}`
      : `${config.videoQuality === "best" ? "Best" : config.videoQuality === "smallest" ? "Smallest" : `${config.videoQuality}p`} · ${config.videoContainer.toUpperCase()}`;
  const meta = {
    uploader: video.uploader ?? video.channel ?? undefined,
    thumbnail: video.thumbnail ?? undefined,
    source: video.extractor_key ?? undefined,
    duration: video.duration || undefined,
  };

  let filePath = "";
  let savedCount = 0;
  // The background job, once it started: its id names the history entry, and its folder is marked settled at the end.
  let job: { runId: string; dir: string } | undefined;
  // Another command settled the job first: it recorded the download and counted it, so this one does neither.
  let settledElsewhere = false;
  let failed = false;
  // The person paused it: it waits in Download History, and is counted and settled when it ends after a resume.
  let paused = false;
  try {
    // The worker runs it, so it finishes even when the chat is closed; Download History shows it then.
    const started = await runVideoJob(
      jobEnv(),
      videoJob({
        init: { kind, url, folder: downloadPath, title, format: formatLabel, meta },
        binaryPath: ytdlPath,
        options: {
          url,
          format,
          outputTemplate: outputTemplateIn(downloadPath, forMedia(extras.fileName, kind === "audio")),
          customName: customName(extras.fileName),
          forceIpv4,
          ffmpegPath,
          denoPath: deno,
          idleMs: getIdleTimeoutMs(),
          knownSitesOnly: true,
          extractors,
          cookiesFromBrowser,
          // As a download from the form does: the saved metadata and SponsorBlock choices.
          embedMetadata: extras.embedMetadata,
          sponsorCut: extras.sponsorCut,
          useConfig: extras.useConfig,
        },
        list: false,
        noun: audioFormat ? "file" : "video",
        verb: "Download",
        rateCheck,
        cookiesFromBrowser,
        count: 1,
      }),
      // While the job waits in the queue this simply waits; a pause ends the wait (see `paused`).
      { whenPaused: "reject" },
    );
    job = { runId: started.runId, dir: started.dir };
    savedCount = started.savedCount;
    ({ filePath } = started.result);
    if (filePath && savedCount === 0) savedCount = 1;
  } catch (error) {
    if (error instanceof PausedJobError) {
      paused = true;
      return pausedToolText(error.reason);
    }
    if (error instanceof AlreadyRunningError) throw new Error(alreadyToolText(error.state));
    if (error instanceof SettledElsewhereError) {
      settledElsewhere = true;
      // The other command recorded it; this one only says how it ended.
      const elsewhere = settledOutcome(error.dir);
      if (elsewhere && elsewhere.outcome.status !== "done") {
        const { title, message } = elsewhere.outcome;
        throw new Error(message ? `${title}: ${message}` : title);
      }
      if (!elsewhere?.outcome.filePath) throw new Error("The download finished. See it in Download History.");
      filePath = elsewhere.outcome.filePath;
    } else {
      failed = true;
      const { runId, dir, savedCount: saved } = error as { runId?: string; dir?: string; savedCount?: number };
      if (runId && dir) job = { runId, dir };
      savedCount = saved ?? savedCount;
      if (isYouTube(url) && isYouTubeRateLimitError(error)) {
        const notice = await recordYouTubeRateLimitHit({ url, cookiesFromBrowser, video, error });
        if (notice) throw new Error(`${notice.title}: ${notice.message}`);
      }
      throw new Error(
        `Failed to download ${audioFormat ? "audio" : "video"}: ${errorSummary(error instanceof Error ? error.message : String(error))}`,
      );
    }
  } finally {
    if (paused) {
      // Counted once, at the job's real end, by whichever command settles it then: here it is only let go of.
      releaseYouTubeHold(rateCheck.reservationId);
    } else if (!settledElsewhere) {
      await settleYouTubeReservation({ reservationId: rateCheck.reservationId, actualCount: savedCount });
    }
    // A failed download is not listed (as before); its job is settled all the same, so no later start lists it.
    if (failed && job) await markSettledAfter(job.dir);
  }

  if (!filePath) {
    if (job) await markSettledAfter(job.dir);
    throw new Error("Could not determine downloaded file path");
  }

  // Show AI downloads in the Download History too, under the job's id: a later settle of the job replaces this entry.
  // Settled elsewhere, the command that settled it listed it and marked the job settled.
  if (!settledElsewhere) {
    const recorded = recordDownload({
      id: job?.runId ?? randomUUID(),
      url,
      kind,
      status: "done",
      title,
      ...meta,
      format: formatLabel,
      folder: downloadPath,
      filePath,
      startedAt,
      finishedAt: Date.now(),
    });
    if (job) await markSettledAfter(job.dir, recorded);
    else await recorded;
  }

  return {
    downloadedPath: filePath,
    fileName: path.basename(filePath),
    title: sanitizeVideoTitle(video.title),
    duration: video.duration,
  };
}
