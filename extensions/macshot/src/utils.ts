import { getSelectedFinderItems } from "@raycast/api";
import { statSync } from "node:fs";
import { extname } from "node:path";

// The formats macshot opens. It silently ignores anything else.
const supportedExtensions = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".tiff",
  ".tif",
  ".bmp",
  ".gif",
  ".heic",
  ".heif",
  ".webp",
  ".icns",
  ".mp4",
  ".m4v",
  ".mov",
]);

export function isSupportedFile(path: string): boolean {
  try {
    return supportedExtensions.has(extname(path).toLowerCase()) && statSync(path).isFile();
  } catch {
    return false;
  }
}

export async function getSelectedFinderPaths(): Promise<string[]> {
  try {
    return (await getSelectedFinderItems()).map((item) => item.path);
  } catch {
    // Thrown when Finder isn't the frontmost application.
    return [];
  }
}
