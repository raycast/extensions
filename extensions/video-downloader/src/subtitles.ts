import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { useEffect, useState } from "react";
import { open, showToast, Toast } from "@raycast/api";
import { execa } from "execa";
import { logger } from "@chrismessina/raycast-logger";
import { POST_CHANGED } from "./lib/batch-entries.js";
import type { DownloadMeta } from "./lib/download-status.js";
import { downloadTargetArgs, type LoadedVideo, loadVideoInfo } from "./lib/embedded-video.js";
import { errorForLog, redactUrlSecrets } from "./lib/log-text.js";
import { PATHS_HERE } from "./lib/output-name.js";
import { parseVideoInfo } from "./lib/video-info.js";
import {
  moveSubtitles,
  type SubtitleChoice,
  subtitleArgs,
  subtitleCodesBeside,
  subtitlePath,
} from "./lib/subtitles.js";
import {
  copyToClipboardAction,
  describeYtdlpError,
  getCommonArgs,
  getffmpegPath,
  getytdlPath,
  getYtdlpEnv,
  isMac,
  normalizeVideoUrl,
  singleVideoArgs,
  ytdlpDumpJson,
  ytdlpFetchPage,
} from "./utils.js";

const log = logger.child("[subtitles]");

// The video's info, for a Download History row that only kept its URL, and for
// one video of a post with several, its number and id.
export async function fetchVideoInfo(url: string, batch?: DownloadMeta["batch"]): Promise<LoadedVideo> {
  const ytdlPath = getytdlPath();
  const dumpJson = ytdlpDumpJson(ytdlPath, { playlistItem: batch?.playlistItem });
  const videoUrl = normalizeVideoUrl(url);
  if (batch?.playlistItem) {
    // Not loadVideoInfo, which could answer with another video from the page.
    const stdout = await dumpJson(videoUrl);
    // yt-dlp prints nothing for a number past the last video.
    const video = stdout.trim() ? parseVideoInfo(stdout) : undefined;
    if (!video || video.id !== batch.videoId) throw new Error(POST_CHANGED);
    return video;
  }
  return loadVideoInfo(videoUrl, {
    dumpJson,
    fetchHtml: ytdlpFetchPage(ytdlPath),
  });
}

type SubtitleDownload = {
  video?: LoadedVideo;
  url: string;
  batch?: DownloadMeta["batch"];
  choice: SubtitleChoice;
  base: string;
};

// Writes `<base>.<code>.srt` and returns its path. `base` is the media file's
// path without its extension, so the subtitles sit beside the video. yt-dlp
// deletes an existing subtitle file before it downloads the new one, so it
// works in a temporary folder and a failed download leaves the old file alone.
async function writeSubtitles({ video, url, batch, choice, base }: SubtitleDownload) {
  const ytdlPath = getytdlPath();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "video-downloader-subtitles-"));
  try {
    const args = [
      ...getCommonArgs({ throttle: true }),
      "--skip-download",
      ...singleVideoArgs(batch?.playlistItem),
      // Prints which video the number picked. --print alone would save nothing.
      ...(batch?.playlistItem ? ["--no-simulate", "--print", "video:%(id)s"] : []),
      ...subtitleArgs(choice),
      "--ffmpeg-location",
      getffmpegPath(),
      ...PATHS_HERE,
      "-o",
      "subtitles.%(ext)s",
      ...downloadTargetArgs(video, normalizeVideoUrl(url)),
    ];
    log.log("Downloading subtitles", { args: args.map(redactUrlSecrets) });
    const { stdout } = await execa(ytdlPath, args, { env: getYtdlpEnv(ytdlPath), cwd: tmpDir });
    if (batch?.playlistItem && !(batch.videoId && stdout.split(/\r?\n/).includes(batch.videoId))) {
      throw new Error(POST_CHANGED);
    }
    const downloaded = subtitlePath(path.join(tmpDir, "subtitles"), choice.code);
    // yt-dlp skips a language it can't find with only a warning, and exits 0.
    if (!fs.existsSync(downloaded)) throw new Error(`yt-dlp saved no ${choice.code} subtitles for this video.`);
    const file = subtitlePath(base, choice.code);
    moveSubtitles(downloaded, file);
    return file;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const folderEntries = new Map<string, { mtimeMs: number; entries: string[] }>();

// The languages already saved beside a media file. Download History asks every
// second, so a folder is read again only after something in it changed.
export function savedSubtitleCodes(base: string): string[] {
  const folder = path.dirname(base);
  try {
    const { mtimeMs } = fs.statSync(folder);
    let known = folderEntries.get(folder);
    if (known?.mtimeMs !== mtimeMs) {
      known = { mtimeMs, entries: fs.readdirSync(folder).filter((entry) => entry.endsWith(".srt")) };
      folderEntries.set(folder, known);
    }
    return subtitleCodesBeside(base, known.entries);
  } catch {
    // A folder that is missing or unreadable has no subtitles to offer.
    return [];
  }
}

// The same, kept current while a view is open, including after a file is
// deleted or renamed in Finder.
export function useSavedSubtitleCodes(base: string | undefined): string[] {
  const read = () => (base ? savedSubtitleCodes(base).join(",") : "");
  const [, setSeen] = useState("");
  useEffect(() => {
    if (!base) return;
    setSeen(read());
    const timer = setInterval(() => setSeen(read()), 1000);
    return () => clearInterval(timer);
  }, [base]);
  const codes = read();
  return codes ? codes.split(",") : [];
}

export async function downloadSubtitles({ name, ...subtitles }: SubtitleDownload & { name: string }) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Downloading Subtitles", message: name });
  try {
    const file = await writeSubtitles(subtitles);
    toast.style = Toast.Style.Success;
    toast.title = "Subtitles Downloaded";
    toast.message = path.basename(file);
    toast.primaryAction = {
      title: isMac ? "Show in Finder" : "Show in Explorer",
      shortcut: {
        macOS: { modifiers: ["cmd", "shift"], key: "o" },
        Windows: { modifiers: ["ctrl", "shift"], key: "o" },
      },
      onAction: () => open(path.dirname(file)),
    };
    toast.secondaryAction = {
      title: "Open Subtitles",
      // Not Common.Open, which is Open URL in Download History.
      shortcut: {
        macOS: { modifiers: ["cmd", "shift"], key: "s" },
        Windows: { modifiers: ["ctrl", "shift"], key: "s" },
      },
      onAction: () => open(file),
    };
  } catch (error) {
    log.error("Subtitle download failed", errorForLog(error));
    const friendly = describeYtdlpError(error);
    const raw = error instanceof Error ? error.message : String(error);
    toast.style = Toast.Style.Failure;
    toast.title = "Could Not Download Subtitles";
    toast.message = friendly.message;
    toast.primaryAction = copyToClipboardAction("Copy Error", raw);
    toast.secondaryAction = undefined;
  }
  // Opening another view hides the toast, and updating it doesn't bring it back.
  await toast.show().catch(() => undefined);
}
