import { promises as fs } from "fs";
import * as fsSync from "fs";
import path from "path";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";
import which from "which";
import { getPreferenceValues } from "@raycast/api";
import { TranscriptResult } from "./interfaces";
import { processVttContent } from "./vtt";

// Function to extract video ID from URL
export function extractVideoId(url: string): string | null {
  const patterns = [
    // Short links: youtu.be/<id>
    /(?:https?:\/\/)?(?:www\.)?youtu\.be\/([a-zA-Z0-9_-]+)/,
    // Watch links: youtube.com/watch?v=<id>
    // `v` may appear at any position in the query string, e.g. the URLs produced
    // by YouTube's own share button: watch?feature=shared&v=<id>
    /(?:https?:\/\/)?(?:www\.|m\.|music\.)?youtube\.com\/watch\?(?:[^#]*&)?v=([a-zA-Z0-9_-]+)/,
    // Embed links: youtube.com/embed/<id>
    /(?:https?:\/\/)?(?:www\.|m\.|music\.)?youtube\.com\/embed\/([a-zA-Z0-9_-]+)/,
    // Shorts: youtube.com/shorts/<id>
    /(?:https?:\/\/)?(?:www\.|m\.|music\.)?youtube\.com\/shorts\/([a-zA-Z0-9_-]+)/,
    // Livestreams and their replays: youtube.com/live/<id>
    /(?:https?:\/\/)?(?:www\.|m\.|music\.)?youtube\.com\/live\/([a-zA-Z0-9_-]+)/,
  ];

  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match && match[1]) {
      return match[1];
    }
  }
  return null;
}

// Cache for yt-dlp path to avoid repeated filesystem checks
let cachedYtDlpPath: string | null = null;

function isExecutableFile(filePath: string): boolean {
  try {
    fsSync.accessSync(filePath, fsSync.constants.X_OK);
    return fsSync.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

// Helper to find yt-dlp: preference, env var, common install paths, then PATH
export function resolveYtDlpPath(): string {
  // Return cached path if available
  if (cachedYtDlpPath) {
    return cachedYtDlpPath;
  }

  // 1. Check the extension preference
  const preferencePath = getPreferenceValues<Preferences>().ytDlpPath?.trim();
  if (preferencePath) {
    if (!isExecutableFile(preferencePath)) {
      throw new Error(`The yt-dlp Path preference is not an executable file: ${preferencePath}`);
    }
    cachedYtDlpPath = preferencePath;
    return cachedYtDlpPath;
  }

  // 2. Check environment variable
  if (process.env.YT_DLP_PATH && process.env.YT_DLP_PATH.trim() !== "") {
    cachedYtDlpPath = process.env.YT_DLP_PATH;
    return cachedYtDlpPath;
  }

  // 3. Try common installation paths first
  const commonPaths = [
    "/opt/homebrew/bin/yt-dlp", // Homebrew on Apple Silicon
    "/usr/local/bin/yt-dlp", // Homebrew on Intel Mac
    "/opt/local/bin/yt-dlp", // MacPorts
    path.join(os.homedir(), ".local/bin/yt-dlp"), // pipx and the official install script
    "/usr/bin/yt-dlp", // Linux common path
  ];

  for (const commonPath of commonPaths) {
    if (fsSync.existsSync(commonPath)) {
      cachedYtDlpPath = commonPath;
      return cachedYtDlpPath;
    }
  }

  // 4. Fall back to PATH lookup
  try {
    cachedYtDlpPath = which.sync("yt-dlp");
    return cachedYtDlpPath;
  } catch {
    throw new Error(
      "yt-dlp executable not found. Please install yt-dlp and ensure it is in your PATH, or set its location in the extension preferences.",
    );
  }
}

const execFileAsync = promisify(execFile);

// Sanitize filename to remove invalid characters
export function sanitizeFilename(filename: string): string {
  return filename
    .replace(/[/\\?%*:|"<>]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .substring(0, 255);
}

export async function getVideoTranscript(videoId: string, language: string = "en"): Promise<TranscriptResult> {
  const ytDlpPath = resolveYtDlpPath();
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;

  // Work inside a dedicated temporary directory. `mkdtemp` is guaranteed by the OS to
  // return a fresh, exclusively-owned directory, so concurrent calls can never collide
  // on the output path or delete each other's file during cleanup.
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "fetch-youtube-transcript-"));
  const baseOutputPath = path.join(tempDir, "transcript");

  // The VTT file will be created with the appropriate language extension
  const tempFilePath = `${baseOutputPath}.${language}.vtt`;

  // --print implies simulation unless explicitly disabled. Only write the captions, not the video.
  const commandArgs = [
    "--print",
    "title",
    "--no-simulate",
    "--write-auto-subs",
    "--skip-download",
    "--sub-format",
    "vtt",
    "--sub-lang",
    language,
    "--output",
    baseOutputPath,
    videoUrl,
  ];

  try {
    const { stdout } = await execFileAsync(ytDlpPath, commandArgs);
    // yt-dlp can exit successfully without writing a file for the requested language.
    const captions = await fs.readFile(tempFilePath, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return "";
      throw error;
    });
    const transcript = processVttContent(captions);
    if (!transcript) throw new Error(`No captions found for language: ${language}`);
    return { transcript, title: stdout.trim() || `YouTube Video ${videoId}` };
  } finally {
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore if the directory didn't exist or couldn't be removed
    }
  }
}
