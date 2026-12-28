import { execa } from "execa";
import { checkToolUrl } from "../lib/tool-url.js";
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
  ytdlpDumpJson,
  ytdlpFetchPage,
} from "../utils.js";
import fs from "node:fs";
import path from "node:path";
import { downloadTargetArgs, loadVideoInfo } from "../lib/embedded-video.js";
import { PATHS_HERE, toOutputTemplateText } from "../lib/output-name.js";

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

  const pageUrl = normalizeVideoUrl(checkToolUrl(input.url));
  const video = await loadVideoInfo(pageUrl, {
    dumpJson: ytdlpDumpJson(ytdlPath),
    fetchHtml: ytdlpFetchPage(ytdlPath),
  });

  // Check if it's a live stream
  if (isLiveStream(video)) {
    throw new Error("Live streams are not supported");
  }

  // Set up download options. --no-playlist matches the single-video metadata
  // fetched above, so a playlist URL downloads just the requested video.
  const options: string[] = [...getCommonArgs(), "--no-playlist", ...PATHS_HERE];
  // yt-dlp names a stream found in a page after the stream's ID, so name it after the page.
  if (video.mediaUrl) options.push("-o", `${toOutputTemplateText(sanitizeVideoTitle(video.title))} (%(id)s).%(ext)s`);

  // Getet the best video+audio format
  const formats = getFormats(video);
  const bestFormat = formats["Video"][0]; // First format in Video category is best quality
  if (bestFormat) {
    const formatValue = getFormatValue(bestFormat, video.formats);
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
  const target = downloadTargetArgs(video, pageUrl);
  // yt-dlp expands variables in -P, so the folder is the working directory.
  fs.mkdirSync(downloadPath, { recursive: true });
  const result = await execa(ytdlPath, [...options, ...target], { env: getYtdlpEnv(ytdlPath), cwd: downloadPath });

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
