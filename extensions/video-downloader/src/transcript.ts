import { execa } from "execa";
import fs from "node:fs";
import os from "node:os";
import path from "path";
import { PATHS_HERE } from "./lib/output-name.js";
import { parseVideoInfo } from "./lib/video-info.js";
import {
  getAudioLanguages,
  getffmpegPath,
  getytdlPath,
  getYtdlpEnv,
  getCommonArgs,
  isLiveStream,
  normalizeVideoUrl,
  sanitizeVideoTitle,
} from "./utils.js";
import SRTParser from "srt-parser-2";

export default async function extractTranscript(url: string, language: string = "en", useVoz = false) {
  const ytdlPath = getytdlPath();
  const ffmpegPath = getffmpegPath();

  // Validate yt-dlp exists
  if (!fs.existsSync(ytdlPath)) {
    throw new Error("yt-dlp is not installed");
  }
  if (!fs.existsSync(ffmpegPath)) {
    throw new Error("ffmpeg is not installed");
  }

  // First get video info to get the title
  const videoInfo = await execa(
    ytdlPath,
    [
      ...getCommonArgs({ throttle: true }),
      "--no-playlist",
      // Overrides a --no-simulate in the user's yt-dlp config.
      "--simulate",
      "--dump-json",
      "--",
      normalizeVideoUrl(url),
    ],
    { env: getYtdlpEnv(ytdlPath) },
  );

  const video = parseVideoInfo(videoInfo.stdout);

  // Check if it's a live stream
  if (isLiveStream(video)) {
    throw new Error("Live streams are not supported");
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "video-downloader-"));

  try {
    // Download subtitles using yt-dlp
    const subtitleResult = await execa(
      ytdlPath,
      [
        ...getCommonArgs({ throttle: true }),
        "--no-playlist",
        "--write-sub", // Write subtitle file
        "--write-auto-sub", // Write automatically generated subtitles
        "--skip-download", // Don't download the video
        "--sub-lang", // Specify subtitle language
        language,
        "--convert-subs", // Convert subtitles to srt format
        "srt",
        "--ffmpeg-location",
        ffmpegPath,
        ...PATHS_HERE,
        "-o", // Output template, relative to tmpDir: yt-dlp expands variables in a path
        "%(id)s.%(ext)s",
        "--",
        normalizeVideoUrl(url),
      ],
      { env: getYtdlpEnv(ytdlPath), cwd: tmpDir },
    );

    if (subtitleResult.failed) {
      throw new Error("Failed to download subtitles");
    }

    // Find the downloaded subtitle file. yt-dlp names files `<id>.<lang>.srt`
    // (e.g. `abc.en.srt`, `abc.en-US.srt`, `abc.en-orig.srt`). Match the
    // requested language (and its regional/auto variants) so we don't return a
    // fallback-language track as if it were the requested transcript.
    const files = fs.readdirSync(tmpDir).filter((f) => f.endsWith(".srt"));
    const wanted = language.toLowerCase();
    const subtitleFile = files.find((f) => {
      const lang = f.slice(0, -".srt".length).split(".").pop()?.toLowerCase() ?? "";
      return lang === wanted || lang.startsWith(`${wanted}-`);
    });

    const captions = subtitleFile ? cleanUpSrt(fs.readFileSync(path.join(tmpDir, subtitleFile), "utf-8")) : "";
    const title = sanitizeVideoTitle(video.title);
    if (captions) return { transcript: captions, title };

    const missing = `No usable ${language} subtitles found for this video`;
    if (!useVoz || process.platform !== "darwin") throw new Error(missing);
    const voz = ["/opt/homebrew/bin/desertant", "/usr/local/bin/desertant"].find((file) => fs.existsSync(file));
    if (!voz) {
      throw new Error(
        `${missing}. For local transcription on Apple Silicon, run: brew install desert-ant-labs/tap/desertant`,
      );
    }

    const original = getAudioLanguages(video)?.original;
    const transcript = await transcribeAudio(voz, ytdlPath, ffmpegPath, tmpDir, url, original);
    return { transcript, title };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function transcribeAudio(
  voz: string,
  ytdlPath: string,
  ffmpegPath: string,
  tmpDir: string,
  url: string,
  original?: string,
) {
  // Never fall back to a dub if the original is only available in a combined stream.
  const format = original ? `bestaudio[language=${original}]/best[language=${original}]` : "bestaudio/best";
  await execa(
    ytdlPath,
    [
      ...getCommonArgs({ throttle: true }),
      "--no-playlist",
      "--no-progress",
      "--format",
      format,
      "--extract-audio",
      "--audio-format",
      "m4a",
      "--ffmpeg-location",
      ffmpegPath,
      "-o",
      path.join(tmpDir, "audio.%(ext)s"),
      "--",
      normalizeVideoUrl(url),
    ],
    { env: getYtdlpEnv(ytdlPath) },
  );

  const { stdout } = await execa(voz, ["voz", "--quiet", "--format", "txt", path.join(tmpDir, "audio.m4a")]);
  const transcript = stdout.trim();
  if (!transcript) throw new Error("Voz found no speech in this video");
  return transcript;
}

function cleanUpSrt(srtContent: string): string {
  const parser = new SRTParser();
  const subtitles = parser.fromSrt(srtContent);

  let cleanedText = "";
  let previousText = "";

  for (const subtitle of subtitles) {
    const currentText = subtitle.text.trim();

    // Skip empty subtitles
    if (!currentText) continue;

    // Skip if this subtitle is exactly the same as the previous one
    if (currentText === previousText) continue;

    // If current text contains the previous text, just add the new part
    if (currentText.includes(previousText) && previousText !== "") {
      const newPart = currentText.substring(previousText.length).trim();
      if (newPart) {
        cleanedText += " " + newPart;
      }
    }
    // If this is completely new text
    else if (!previousText.includes(currentText)) {
      if (cleanedText) cleanedText += " ";
      cleanedText += currentText;
    }

    previousText = currentText;
  }

  return cleanedText
    .replace(/\s+/g, " ") // Normalize whitespace
    .replace(/<[^>]+>/g, "") // Remove HTML tags
    .replace(/\{[^}]+\}/g, "") // Remove curly brace formatting
    .replace(/\[.*?\]/g, "") // Remove square bracket content
    .replace(/\([^)]*\)/g, "") // Remove parentheses content
    .replace(/♪/g, "") // Remove music symbols
    .trim();
}
