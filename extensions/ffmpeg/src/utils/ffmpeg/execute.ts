import { execFile, spawn } from "child_process";
import * as fs from "fs";
import * as path from "path";
import stripAnsi from "strip-ansi";

const SEARCH_DIRS = ["/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin", "/opt/X11/bin", "/opt/homebrew/bin"];

// Binary locations are looked up once per session instead of spawning a shell before every command.
const binaryPaths = new Map<string, string>();

function findBinary(name: string) {
  const cached = binaryPaths.get(name);
  if (cached !== undefined) {
    return cached;
  }
  const found = SEARCH_DIRS.map((dir) => path.join(dir, name)).find((candidate) => fs.existsSync(candidate)) ?? "";
  binaryPaths.set(name, found);
  return found;
}

export function getFFmpegPath() {
  return findBinary("ffmpeg");
}

export function getFFprobePath() {
  return findBinary("ffprobe");
}

export function isFFmpegInstalled() {
  return !!getFFmpegPath();
}

/**
 * Runs ffprobe without a shell and without blocking the extension; resolves with stdout.
 */
export function runFFprobe(args: string[], signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const binary = getFFprobePath();
    if (!binary) {
      reject(new Error("ffprobe not found"));
      return;
    }
    execFile(binary, args, { maxBuffer: 64 * 1024 * 1024, signal }, (error, stdout) => {
      if (error) {
        reject(error);
      } else {
        resolve(stdout);
      }
    });
  });
}

function spawnAsync(
  binary: string,
  args: string[],
  onContent?: (content: string) => void,
  signal?: AbortSignal,
): Promise<number | null> {
  return new Promise((resolve) => {
    if (!binary) {
      resolve(null);
      return;
    }
    const child = spawn(binary, args, { signal });
    if (onContent) {
      child.stdout.on("data", (data) => onContent(stripAnsi(data.toString())));
      child.stderr.on("data", (data) => onContent(stripAnsi(data.toString())));
    }
    child.on("error", () => resolve(null));
    child.on("close", (code) => resolve(code));
  });
}

export function executeFFmpegCommandAsync({
  args,
  onContent,
  signal,
}: {
  args: string[];
  onContent?: (content: string) => void;
  signal?: AbortSignal;
}): Promise<number | null> {
  return spawnAsync(getFFmpegPath(), args, onContent, signal);
}

export function executeFFprobeCommandAsync({
  args,
  onContent,
}: {
  args: string[];
  onContent: (content: string) => void;
}): Promise<number | null> {
  return spawnAsync(getFFprobePath(), args, onContent);
}

/**
 * Runs ffmpeg with machine-readable progress. `onProgress` gets 0–1 when `duration` (seconds) is known.
 * Resolves with the exit code and the tail of stderr (where filters such as ebur128 print their results).
 */
export function runFFmpeg(
  args: string[],
  {
    signal,
    duration,
    onProgress,
  }: { signal?: AbortSignal; duration?: number; onProgress?: (fraction: number) => void },
): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const binary = getFFmpegPath();
    if (!binary) {
      resolve({ code: null, stderr: "ffmpeg not found" });
      return;
    }
    const child = spawn(binary, ["-hide_banner", "-nostats", "-progress", "pipe:1", ...args], { signal });
    let stderr = "";
    let stdoutBuffer = "";
    child.stderr.on("data", (data) => {
      stderr = (stderr + data.toString()).slice(-2 * 1024 * 1024);
    });
    child.stdout.on("data", (data) => {
      stdoutBuffer += data.toString();
      const lines = stdoutBuffer.split("\n");
      stdoutBuffer = lines.pop() ?? "";
      for (const line of lines) {
        const match = line.match(/^out_time_us=(\d+)/);
        if (match && onProgress && duration && duration > 0) {
          onProgress(Math.min(1, Number(match[1]) / 1e6 / duration));
        }
      }
    });
    child.on("error", (error) => resolve({ code: null, stderr: stderr + String(error) }));
    child.on("close", (code) => resolve({ code, stderr }));
  });
}
