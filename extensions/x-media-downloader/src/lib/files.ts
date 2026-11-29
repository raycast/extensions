import axios from "axios";
import { createWriteStream, existsSync, lstatSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { parse, resolve } from "node:path";
import { pipeline } from "node:stream/promises";

export const DEFAULT_FILENAME_TEMPLATE = "{username}_{tweetId}";

export interface FilenameVars {
  username: string;
  tweetId: string;
  index: number;
  date: string;
}

export function formatFilename(template: string, vars: FilenameVars): string {
  const replaced = template.replace(/\{(\w+)\}/g, (_, key: string) => {
    switch (key) {
      case "username":
        return vars.username;
      case "tweetId":
        return vars.tweetId;
      case "index":
        return String(vars.index);
      case "date":
        return vars.date;
      default:
        return "";
    }
  });
  return sanitizeFilename(replaced) || `${vars.username}_${vars.tweetId}`;
}

function sanitizeFilename(name: string): string {
  // eslint-disable-next-line no-control-regex
  const controlAndReserved = /[\\/:*?"<>|\x00-\x1f]/g;
  return name.replace(controlAndReserved, "_").trim().slice(0, 200);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function ensureUniquePath(target: string): string {
  if (!existsSync(target)) return target;
  const { dir, name, ext } = parse(target);
  for (let i = 2; i < 1000; i++) {
    const candidate = resolve(dir, `${name} (${i})${ext}`);
    if (!existsSync(candidate)) return candidate;
  }
  throw new Error(`Too many duplicate files for: ${target}`);
}

export function resolveFolder(preference: string | undefined): string {
  const value = preference?.trim();
  if (!value) return resolve(homedir(), "Downloads");
  if (value.startsWith("~")) return resolve(homedir(), value.slice(1).replace(/^[\\/]+/, ""));
  return value;
}

export function isUsableDirectory(path: string): boolean {
  try {
    return existsSync(path) && lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

export async function downloadFile(
  fileUrl: string,
  destination: string,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await axios.get(fileUrl, {
    responseType: "stream",
    signal,
    onDownloadProgress: (event) => {
      if (onProgress && typeof event.progress === "number") {
        onProgress(event.progress);
      }
    },
  });
  try {
    await pipeline(response.data, createWriteStream(destination));
  } catch (error) {
    await unlink(destination).catch(() => {});
    throw error;
  }
}
