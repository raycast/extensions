import { openAsBlob } from "node:fs";
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { requestUploads } from "./api";

const MEDIA_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".m4v": "video/x-m4v",
  ".webm": "video/webm",
};

/** TikTok takes the most photos; the other platforms use the first ones they allow. */
const MAX_PHOTOS = 35;
const MAX_FILE_MB = 500;

function getMediaType(pathOrUrl: string): string | undefined {
  return MEDIA_TYPES[extname(pathOrUrl.split(/[?#]/)[0]).toLowerCase()];
}

export function isVideo(pathOrUrl: string): boolean {
  return getMediaType(pathOrUrl)?.startsWith("video/") ?? false;
}

/** What is wrong with the files picked for a post, or undefined when they can go in one. */
export function findMediaProblem(paths: string[]): string | undefined {
  const unknown = paths.find((path) => !getMediaType(path));
  if (unknown) {
    return `${basename(unknown)} isn't a photo or video Postrippl takes (JPG, PNG, GIF, WebP, MP4, MOV, WebM)`;
  }
  if (paths.some(isVideo) && paths.length > 1) {
    return "A post takes one video, or photos only";
  }
  return paths.length > MAX_PHOTOS ? `A post takes up to ${MAX_PHOTOS} photos` : undefined;
}

/** `~/photo.jpg` and `file:///…` as a plain path. */
function toPath(file: string): string {
  if (file.startsWith("file://")) {
    return fileURLToPath(file);
  }
  return file.startsWith("~/") ? join(homedir(), file.slice(2)) : file;
}

/** Uploads files from this computer and returns the links a post takes. */
export async function uploadFiles(files: string[]): Promise<string[]> {
  if (files.length === 0) {
    return [];
  }
  const paths = files.map(toPath);
  const problem = findMediaProblem(paths);
  if (problem) {
    throw new Error(problem);
  }
  const described = await Promise.all(
    paths.map(async (path) => {
      const file = await stat(path).catch(() => undefined);
      if (!file?.isFile() || file.size === 0) {
        throw new Error(`${basename(path)} is empty or no longer there. Pick it again.`);
      }
      if (file.size > MAX_FILE_MB * 1024 * 1024) {
        throw new Error(`${basename(path)} is over ${MAX_FILE_MB} MB.`);
      }
      return { name: basename(path), type: getMediaType(path) as string, size: file.size };
    }),
  );

  const uploads = await requestUploads(described);
  for (const [index, path] of paths.entries()) {
    const { name, type } = described[index];
    // Read from disk as it goes out, so a long video never sits in memory.
    const response = await fetch(uploads[index].uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": type },
      body: await openAsBlob(path, { type }),
    });
    if (!response.ok) {
      throw new Error(`${name} couldn't be uploaded (${response.status}). Try again.`);
    }
  }
  return uploads.map(({ mediaUrl }) => mediaUrl);
}

/** "3 photos", "1 video", or both. */
export function describeMedia(media: string[]): string {
  const videos = media.filter(isVideo).length;
  const photos = media.length - videos;
  return [
    photos && `${photos} ${photos === 1 ? "photo" : "photos"}`,
    videos && `${videos} ${videos === 1 ? "video" : "videos"}`,
  ]
    .filter(Boolean)
    .join(" and ");
}
