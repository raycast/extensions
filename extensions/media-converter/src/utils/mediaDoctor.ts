import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { findFFmpegPath } from "./ffmpeg";
import { parseMediaInspection, type MediaInspection } from "./mediaProbe";

const execute = promisify(execFile);
export type Finding = { level: "ok" | "tip" | "problem"; title: string; advice: string };
export type Report = { finding: Finding; inspection?: MediaInspection; setup?: boolean };

function problem(title: string, advice: string): Finding {
  return { level: "problem", title, advice };
}

export function diagnose(info: MediaInspection, log: string): Finding {
  const video = info.streams.find((s) => s.type === "video");
  const audio = info.streams.some((s) => s.type === "audio");
  if (!video && !audio) {
    if (/moov atom not found/i.test(log))
      return problem(
        "Missing playback index",
        "The recording may not have finished or the download may be incomplete. Get a fresh copy from the original device or source.",
      );
    if (/permission denied|operation not permitted/i.test(log))
      return problem("Access denied", "Check file permissions or copy the file to a folder you can access.");
    if (info.streams.some((s) => s.type === "subtitle"))
      return problem("Subtitles only", "Choose the matching movie to check playback.");
    return problem(
      "Couldn’t read this file",
      "It may be incomplete or in an unsupported format. Try opening the original or downloading it again.",
    );
  }
  if (/could not find codec parameters|unknown decoder|decoder .*not found/im.test(log)) {
    return problem(
      "Can’t identify a track",
      "Try a newer FFmpeg build with support for this format before converting.",
    );
  }
  if (/\[.+?\].*(?:corrupt|partial file|invalid nal unit)/im.test(log)) {
    return {
      level: "tip",
      title: "Possible damaged data",
      advice: "Run a full check before relying on this copy. If playback breaks, retrieve the original.",
    };
  }
  if (video && !audio && /\.(mp4|mov|mkv|webm|avi|m4v|mpg)$/i.test(info.extension)) {
    return {
      level: "tip",
      title: "No audio track",
      advice:
        "This video has no sound track. If you expected sound, check the recording or export settings. Converting won’t bring it back.",
    };
  }
  if (video && ["hevc", "av1", "vp9"].includes(video.codec ?? "") && !/\.(heic|heif|avif)$/i.test(info.extension)) {
    return {
      level: "tip",
      title: "Some players may need a different format",
      advice:
        "If this video won’t play on another device, try converting a copy to MP4 with H.264 video and AAC audio.",
    };
  }
  return {
    level: "ok",
    title: "File looks readable",
    advice: "The initial check found no obvious issues. Run a full check to test decoding from start to finish.",
  };
}

export async function checkMedia(file: string, signal: AbortSignal): Promise<Report> {
  const stats = await stat(file).catch(() => null);
  if (!stats || !stats.isFile())
    return {
      finding: problem("File unavailable", "Choose a local media file you can open, not a folder or a missing file."),
    };
  if (!stats.size)
    return { finding: problem("Empty file", "There’s no media data here. Download or export the file again.") };
  const ffmpeg = await findFFmpegPath();
  if (!ffmpeg)
    return {
      setup: true,
      finding: problem("FFmpeg needs setup", "Open Convert Media to configure FFmpeg, then check the file again."),
    };
  // A probe without an output always exits nonzero. Parse the input description, not the exit code.
  let log = "";
  try {
    await execute(ffmpeg.path, [...localArgs, "-i", path.resolve(file)], {
      signal,
      timeout: 15000,
      maxBuffer: 2048 * 1024,
    });
  } catch (error) {
    const failure = error as { stderr?: string; killed?: boolean; code?: number | string };
    if (failure.killed || typeof failure.code !== "number") throw error;
    log = failure.stderr ?? "";
  }
  const inspection = parseMediaInspection(log, file);
  return { inspection, finding: diagnose(inspection, log) };
}

const localArgs = ["-hide_banner", "-nostdin", "-protocol_whitelist", "file"];

export async function scanMedia(file: string, signal: AbortSignal): Promise<Finding> {
  const ffmpeg = await findFFmpegPath();
  if (!ffmpeg) return problem("FFmpeg needs setup", "Open Convert Media to configure FFmpeg.");
  try {
    // Decode every audio/video track locally, discard frames and never write a file.
    const { stderr } = await execute(
      ffmpeg.path,
      [
        ...localArgs,
        "-v",
        "error",
        "-xerror",
        "-abort_on",
        "empty_output_stream",
        "-i",
        path.resolve(file),
        "-map",
        "0:v?",
        "-map",
        "0:a?",
        "-f",
        "null",
        "-",
      ],
      { signal, maxBuffer: 1024 * 1024 },
    );
    // With -v error, even a successful exit can report damaged frames.
    if (stderr.trim()) {
      return problem("Playback data error", "FFmpeg reported errors while decoding. Try a fresh download or export.");
    }
    return {
      level: "ok",
      title: "Full check passed",
      advice: "FFmpeg decoded the media without reporting an error. Playback still depends on the app and device.",
    };
  } catch (error) {
    if (signal.aborted) throw error;
    const log = (error as { stderr?: string }).stderr ?? "";
    if (/decoder .*not found|unknown decoder|unsupported codec|no decoder/i.test(log))
      return problem(
        "Decoder unavailable",
        "Try a full FFmpeg build that supports this file. The file itself may be fine.",
      );
    if (/corrupt|invalid data|error while decoding|partial file|invalid nal unit/i.test(log))
      return problem(
        "Playback data error",
        "FFmpeg hit a decoding error. Try a fresh download or export and keep the original.",
      );
    return problem(
      "Full check couldn’t finish",
      "Check that the file is still available and your FFmpeg build supports its tracks.",
    );
  }
}
