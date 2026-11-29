import axios from "axios";
import { statSync } from "node:fs";
import { open, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, parse, resolve } from "node:path";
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

async function reserveUniqueFile(target: string) {
  const { dir, name, ext } = parse(target);
  for (let i = 1; i < 1000; i++) {
    const path = i === 1 ? target : resolve(dir, `${name} (${i})${ext}`);
    try {
      return { path, file: await open(path, "wx") };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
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
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export async function downloadFile(
  fileUrl: string,
  folder: string,
  filename: string,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<string> {
  const directory = resolve(folder);
  const target = resolve(directory, filename);
  if (dirname(target) !== directory) throw new Error("Invalid download filename");
  const { path, file } = await reserveUniqueFile(target);
  try {
    const response = await axios.get(fileUrl, {
      responseType: "stream",
      signal,
      onDownloadProgress: (event) => {
        if (onProgress && typeof event.progress === "number") {
          onProgress(event.progress);
        }
      },
    });
    await pipeline(response.data, file.createWriteStream());
    return path;
  } catch (error) {
    await file.close().catch(() => {});
    await unlink(path).catch(() => {});
    throw error;
  }
}
