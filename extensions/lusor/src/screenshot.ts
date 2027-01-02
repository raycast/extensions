import type { Lusor } from "@lusor/sdk";
import { randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { type FileHandle, lstat, mkdir, open, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { isHttpsUrl } from "./lusor";

export const MAX_SCREENSHOT_BYTES = 20 * 1024 * 1024;
export const DATA_IMAGE_PATTERN = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i;
export const EXCLUSIVE_CREATE_FLAGS =
  fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | fsConstants.O_NOFOLLOW;
export const CHAT_SCREENSHOTS_DIR_NAME = "chat-screenshots";
export const CHAT_SCREENSHOT_MAX_FILES = 5;
export const CHAT_SCREENSHOT_MAX_AGE_MS = 15 * 60 * 1000;

const CHAT_SCREENSHOT_FILE_PATTERN = /^screen-[0-9a-f-]+\.(png|jpg|webp)$/i;

export type ExtractedScreenshot = {
  source: string;
  width?: number;
  height?: number;
};

export type ImageExtension = "png" | "jpg" | "webp";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined;
}

function screenshotSourceFromRecord(record: Record<string, unknown>): ExtractedScreenshot | undefined {
  if (record.ok === false) return undefined;
  const candidates = [record.screenshot, record.image, record.dataUrl, record.url];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && (DATA_IMAGE_PATTERN.test(candidate) || isHttpsUrl(candidate))) {
      return {
        source: candidate,
        width: positiveInt(record.width),
        height: positiveInt(record.height),
      };
    }
  }
  return undefined;
}

export function extractScreenshotFromInteract(status: Lusor.InteractStatus): ExtractedScreenshot | undefined {
  if (typeof status.output === "string" && status.output.trim()) {
    try {
      const parsed: unknown = JSON.parse(status.output);
      if (Array.isArray(parsed)) {
        for (let i = parsed.length - 1; i >= 0; i -= 1) {
          const item = parsed[i];
          if (!isRecord(item)) continue;
          const found = screenshotSourceFromRecord(item);
          if (found) return found;
        }
      } else if (isRecord(parsed)) {
        const found = screenshotSourceFromRecord(parsed);
        if (found) return found;
      }
    } catch {
      const trimmed = status.output.trim();
      if (DATA_IMAGE_PATTERN.test(trimmed) || isHttpsUrl(trimmed)) {
        return { source: trimmed };
      }
    }
  }

  const docShot = status.data?.screenshot;
  if (typeof docShot === "string" && (DATA_IMAGE_PATTERN.test(docShot) || isHttpsUrl(docShot))) {
    return { source: docShot };
  }
  const docShots = status.data?.screenshots;
  if (Array.isArray(docShots)) {
    for (let i = docShots.length - 1; i >= 0; i -= 1) {
      const candidate = docShots[i];
      if (typeof candidate === "string" && (DATA_IMAGE_PATTERN.test(candidate) || isHttpsUrl(candidate))) {
        return { source: candidate };
      }
    }
  }
  return undefined;
}

export function extractHttpsScreenshotFromEvents(events: readonly Lusor.SessionEvent[]): string | undefined {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (!event || !isRecord(event.data)) continue;
    const candidates = [
      event.data.screenshot_url,
      event.data.screenshotUrl,
      event.data.screenshot,
      event.data.frame_url,
      event.data.image,
    ];
    for (const candidate of candidates) {
      if (isHttpsUrl(candidate)) return candidate;
    }
  }
  return undefined;
}

export function detectImageExtension(bytes: Buffer): ImageExtension | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export function decodeDataImage(source: string): { bytes: Buffer; ext: ImageExtension } {
  const dataMatch = DATA_IMAGE_PATTERN.exec(source);
  if (!dataMatch?.[2]) {
    throw new Error("Lusor returned an invalid screenshot payload.");
  }
  const bytes = Buffer.from(dataMatch[2].replace(/\s+/g, ""), "base64");
  if (bytes.length === 0 || bytes.length > MAX_SCREENSHOT_BYTES) {
    throw new Error("The screenshot payload was empty or too large.");
  }
  const ext = detectImageExtension(bytes);
  if (!ext) {
    throw new Error("Lusor returned an unsupported screenshot format.");
  }
  return { bytes, ext };
}

export async function writeExclusiveScreenshotFile(filePath: string, bytes: Buffer): Promise<void> {
  let handle: FileHandle | undefined;
  let ownedFilePath: string | null = null;
  try {
    handle = await open(filePath, EXCLUSIVE_CREATE_FLAGS, 0o600);
    // INVARIANT: Record ownership as soon as exclusive creation succeeds, before writing any bytes.
    ownedFilePath = filePath;
    await handle.writeFile(bytes);
    await handle.close();
    handle = undefined;
  } catch (err) {
    if (handle) {
      await handle.close().catch(() => {});
    }
    if (ownedFilePath) {
      await unlink(ownedFilePath).catch(() => {});
    }
    throw err;
  }
}

export async function pruneChatScreenshots(
  dir: string,
  keepFileName: string,
  nowMs = Date.now(),
  maxFiles = CHAT_SCREENSHOT_MAX_FILES,
  maxAgeMs = CHAT_SCREENSHOT_MAX_AGE_MS,
): Promise<void> {
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch {
    return;
  }

  const keptCandidates: Array<{ filePath: string; mtimeMs: number }> = [];
  const toDelete: string[] = [];

  for (const name of entries) {
    if (name === keepFileName || !CHAT_SCREENSHOT_FILE_PATTERN.test(name)) continue;
    const filePath = path.join(dir, name);
    try {
      const stats = await lstat(filePath);
      if (!stats.isFile() || stats.isSymbolicLink()) continue;
      if (nowMs - stats.mtimeMs > maxAgeMs) {
        toDelete.push(filePath);
      } else {
        keptCandidates.push({ filePath, mtimeMs: stats.mtimeMs });
      }
    } catch {
      continue;
    }
  }

  keptCandidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const keepAllowance = Math.max(0, maxFiles - 1);
  for (const stale of keptCandidates.slice(keepAllowance)) {
    toDelete.push(stale.filePath);
  }

  await Promise.all(toDelete.map((filePath) => unlink(filePath).catch(() => {})));
}

export async function persistChatScreenshot(params: {
  supportPath: string;
  source: string;
  nowMs?: number;
}): Promise<{ filePath: string; fileUrl: string }> {
  const { bytes, ext } = decodeDataImage(params.source);
  const dir = path.join(params.supportPath, CHAT_SCREENSHOTS_DIR_NAME);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const dirStat = await lstat(dir);
  if (!dirStat.isDirectory() || dirStat.isSymbolicLink()) {
    throw new Error("Invalid screenshot directory.");
  }

  const fileName = `screen-${randomUUID()}.${ext}`;
  const filePath = path.join(dir, fileName);
  await writeExclusiveScreenshotFile(filePath, bytes);
  await pruneChatScreenshots(dir, fileName, params.nowMs);
  return { filePath, fileUrl: pathToFileURL(filePath).href };
}

export function formatScreenshotMarkdownUrl(url: string): string {
  return url.replace(/\(/g, "%28").replace(/\)/g, "%29");
}
