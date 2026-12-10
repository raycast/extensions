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
import {
  LiveStreamError,
  fetchVideoInfo,
  isLiveStream,
  isPlaylistProbe,
  outputTemplateIn,
  runVideoDownload,
} from "../lib/ytdlp.js";
import { getConfig } from "../lib/config.js";
import { composeVideoFormat } from "../lib/video-format.js";
import { detectSource, isSpotify, isYouTube, SPOTIFY_UNSUPPORTED } from "../lib/detect.js";
import {
  checkYouTubeCooldown,
  isYouTubeRateLimitError,
  recordYouTubeRateLimitHit,
  reserveYouTubeDownload,
  settleYouTubeReservation,
} from "../lib/rate-limit.js";
import { isValidUrl, normalizeUrl } from "../lib/url.js";
import { filetypeGuidance } from "../lib/filetype.js";
import { recordDownload } from "../lib/history.js";
import { assertPublicHost } from "../lib/safe-fetch.js";
import { Tool } from "@raycast/api";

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
  // This tool only does video and its audio (yt-dlp). A gallery link would hand
  // yt-dlp a URL it can't use and fail with a raw "No video formats found"
  // dump, so point to the Download command instead. Sites it doesn't recognize
  // are tried through yt-dlp's site extractors, which cover far more than the
  // known list — but not its generic page reader (see `knownSitesOnly`).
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
  if (source === "gallery") {
    throw new Error(`${filetypeGuidance(source)} Use the “Download” command to fetch this URL.`);
  }
  // A prompt-injected link could point yt-dlp at the router or cloud metadata
  // and save the answer to the download folder; read-link refuses those too.
  await assertPublicHost(url, { action: "download" });

  const ytdlPath = getytdlPath();
  const ffmpegPath = getffmpegPath();
  const ffprobePath = getffprobePath();
  const denoPath = getDenoPath();
  const deno = fs.existsSync(denoPath) ? denoPath : undefined;

  // Validate executables exist
  if (!fs.existsSync(ytdlPath)) {
    throw new Error("yt-dlp is not installed");
  }
  if (!fs.existsSync(ffmpegPath)) {
    throw new Error("ffmpeg is not installed");
  }
  if (!fs.existsSync(ffprobePath)) {
    throw new Error("ffprobe is not installed");
  }

  // Check for an active YouTube cooldown before fetching metadata so retries don't keep hitting bot checks.
  const cooldown = await checkYouTubeCooldown({ url });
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
    });
  } catch (error) {
    if (isYouTube(url) && isYouTubeRateLimitError(error)) {
      const notice = await recordYouTubeRateLimitHit({ url, error });
      if (notice) throw new Error(`${notice.title}: ${notice.message}`);
    }
    throw error;
  }

  // Check if it's a live stream
  if (isLiveStream(video)) {
    throw new LiveStreamError();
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

  // Reserve a YouTube hourly slot before spawning yt-dlp (AI tools never pass browser cookies).
  const rateCheck = await reserveYouTubeDownload({ url, count: 1, video });
  if (!rateCheck.allowed) {
    throw new Error(`${rateCheck.title}: ${rateCheck.message}`);
  }

  let filePath = "";
  let savedCount = 0;
  try {
    ({ filePath } = await runVideoDownload(
      ytdlPath,
      {
        url,
        format,
        outputTemplate: outputTemplateIn(downloadPath),
        forceIpv4,
        ffmpegPath,
        denoPath: deno,
        idleMs: getIdleTimeoutMs(),
        knownSitesOnly: true,
        onFileSaved: (count) => {
          savedCount = count;
        },
      },
      () => undefined,
    ));
    if (filePath && savedCount === 0) savedCount = 1;
  } catch (error) {
    if (isYouTube(url) && isYouTubeRateLimitError(error)) {
      const notice = await recordYouTubeRateLimitHit({ url, video, error });
      if (notice) throw new Error(`${notice.title}: ${notice.message}`);
    }
    throw new Error(
      `Failed to download ${audioFormat ? "audio" : "video"}: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    await settleYouTubeReservation({ reservationId: rateCheck.reservationId, actualCount: savedCount });
  }

  if (!filePath) {
    throw new Error("Could not determine downloaded file path");
  }

  // Show AI downloads in the Download History too.
  await recordDownload({
    id: randomUUID(),
    url,
    kind: audioFormat ? "audio" : "video",
    status: "done",
    title: sanitizeVideoTitle(video.title),
    uploader: video.uploader ?? video.channel ?? undefined,
    thumbnail: video.thumbnail ?? undefined,
    source: video.extractor_key ?? undefined,
    duration: video.duration || undefined,
    format: audioFormat
      ? audioFormat.toUpperCase()
      : bestFormat
        ? `${bestFormat.resolution} · ${bestFormat.ext.toUpperCase()}`
        : undefined,
    folder: downloadPath,
    filePath,
    startedAt,
    finishedAt: Date.now(),
  });

  return {
    downloadedPath: filePath,
    fileName: path.basename(filePath),
    title: sanitizeVideoTitle(video.title),
    duration: video.duration,
  };
}
