import { execa } from "execa";
import {
  getAudioLanguages,
  getFormatValue,
  getFormats,
  getLanguageFormatSelector,
  downloadPath,
  getytdlPath,
  getYtdlpEnv,
  getffmpegPath,
  getffprobePath,
  getCommonArgs,
  isLiveStream,
  looksLikeFilePath,
  normalizeVideoUrl,
  sanitizeVideoTitle,
  fastRemux,
} from "../utils.js";
import fs from "node:fs";
import path from "node:path";
import { parseVideoInfo } from "../lib/video-info.js";

type Input = {
  /**
   * The URL of the video to download.
   */
  url: string;
};

export default async function tool(input: Input) {
  const ytdlPath = getytdlPath();
  const ffmpegPath = getffmpegPath();
  const ffprobePath = getffprobePath();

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

  // Get video info and available formats. --no-playlist keeps this to a single
  // video so --dump-json emits one JSON object (a playlist would emit one per
  // line and break JSON.parse below).
  const videoInfo = await execa(
    ytdlPath,
    [
      ...getCommonArgs({ throttle: true }),
      "--no-playlist",
      "--dump-json",
      "--format-sort=res,ext,tbr",
      normalizeVideoUrl(input.url),
    ],
    { env: getYtdlpEnv(ytdlPath) },
  );

  const video = parseVideoInfo(videoInfo.stdout);

  // Check if it's a live stream
  if (isLiveStream(video)) {
    throw new Error("Live streams are not supported");
  }

  // Set up download options. --no-playlist matches the single-video metadata
  // fetched above, so a playlist URL downloads just the requested video.
  const options: string[] = [...getCommonArgs(), "--no-playlist", "-P", downloadPath];

  // Getet the best video+audio format
  const formats = getFormats(video);
  const bestFormat = formats["Video"][0]; // First format in Video category is best quality
  if (bestFormat) {
    const formatValue = getFormatValue(bestFormat);
    const [downloadFormat, recodeFormat] = formatValue.split("#");
    const hasWebmAudio = video.formats.some((f) => f.acodec?.includes("opus") || f.acodec?.includes("vorbis"));
    const canRemux = fastRemux && (recodeFormat !== "webm" || hasWebmAudio);
    options.push("--ffmpeg-location", ffmpegPath);
    // On a dubbed video, ask for the original soundtrack by name.
    const original = getAudioLanguages(video)?.original;
    options.push("--format", (original && getLanguageFormatSelector(bestFormat, video, original)) || downloadFormat);
    options.push(canRemux ? "--remux-video" : "--recode-video", recodeFormat);
  }

  options.push("--print", "after_move:filepath");

  // Execute download
  const result = await execa(ytdlPath, [...options, normalizeVideoUrl(input.url)], { env: getYtdlpEnv(ytdlPath) });

  if (result.failed) {
    throw new Error(`Failed to download video: ${result.stderr}`);
  }

  // Extract file path from output (cross-platform: POSIX path or Windows drive path)
  const filePath = result.stdout.split("\n").find((line) => looksLikeFilePath(line.trim()));

  if (!filePath) {
    throw new Error("Could not determine downloaded file path");
  }

  return {
    downloadedPath: filePath,
    fileName: path.basename(filePath),
    title: sanitizeVideoTitle(video.title),
    duration: video.duration,
  };
}
