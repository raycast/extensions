import { extname } from "node:path";

/** Files picked in Finder or copied to the clipboard, split by whether they look like videos. */
export interface Selection {
  videos: string[];
  others: string[];
  fromClipboard: boolean;
}

// Includes formats macOS can't open, so that TinyClip gets to explain why.
const videoExtensions = new Set(
  "3g2 3gp avi dv flv m2ts m4v mkv mov mp4 mpeg mpg mts ogv qt ts webm wmv".split(" ").map((name) => `.${name}`),
);

export function isVideo(path: string): boolean {
  // Finder gives folders a trailing slash.
  return !path.endsWith("/") && videoExtensions.has(extname(path).toLowerCase());
}

export function sortSelection(paths: string[], fromClipboard = false): Selection {
  return {
    videos: paths.filter(isVideo),
    others: paths.filter((path) => !isVideo(path)),
    fromClipboard,
  };
}
