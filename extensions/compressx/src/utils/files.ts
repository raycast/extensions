import { getSelectedFinderItems } from "@raycast/api";
import { statSync } from "fs";
import path from "path";

export type FileKind = "video" | "image" | "gif" | "pdf" | "epub" | "folder" | "unsupported";

export type SelectedFile = {
  path: string;
  kind: FileKind;
};

// Mirrors the file types the Compresto Mac app accepts.
const VIDEO_EXTENSIONS = new Set([
  "mp4",
  "m4v",
  "mov",
  "avi",
  "mkv",
  "webm",
  "wmv",
  "flv",
  "mpg",
  "mpeg",
  "m2v",
  "3gp",
  "ts",
  "mts",
  "m2ts",
]);
const IMAGE_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "heic",
  "heif",
  "avif",
  "tif",
  "tiff",
  "bmp",
  "svg",
  "dng",
]);

const isDirectory = (filePath: string): boolean => {
  try {
    return statSync(filePath).isDirectory();
  } catch {
    return false;
  }
};

export const getFileKind = (filePath: string): FileKind => {
  if (isDirectory(filePath)) return "folder";

  const extension = path.extname(filePath).slice(1).toLowerCase();
  if (extension === "gif") return "gif";
  if (extension === "pdf") return "pdf";
  if (extension === "epub") return "epub";
  if (VIDEO_EXTENSIONS.has(extension)) return "video";
  if (IMAGE_EXTENSIONS.has(extension)) return "image";
  return "unsupported";
};

/** The paths selected in Finder, or an empty list when nothing is selected or Finder is not frontmost. */
export const getSelectedPaths = async (): Promise<string[]> => {
  try {
    const items = await getSelectedFinderItems();
    return items.map((item) => item.path);
  } catch {
    return [];
  }
};

export const pluralize = (count: number, singular: string, plural = `${singular}s`): string =>
  `${count} ${count === 1 ? singular : plural}`;
