import path from "node:path";
import type { Media } from "@publishq/sdk";

export const MIME_TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  avi: "video/x-msvideo",
};

export function mimeTypeForFile(filePath: string): string | undefined {
  const extension = path.extname(filePath).slice(1).toLowerCase();
  return MIME_TYPE_BY_EXTENSION[extension];
}

export function isVideoFile(filePath: string): boolean {
  return mimeTypeForFile(filePath)?.startsWith("video/") ?? false;
}

export function unsupportedFiles(filePaths: string[]): string[] {
  return filePaths.filter((filePath) => !mimeTypeForFile(filePath)).map((filePath) => path.basename(filePath));
}

/** Raycast markdown reads `raycast-height` off the image URL. */
export function mediaMarkdown(media: Pick<Media, "type" | "url">[], height = 180): string {
  return media
    .map((item) => (item.type === "VIDEO" ? `[▶ Video](${item.url})` : `![](${item.url}?raycast-height=${height})`))
    .join(" ");
}

/** GET /media accepts at most 100 ids per request. */
export function chunkIds(ids: string[], size = 100): string[][] {
  const unique = [...new Set(ids)];
  const chunks: string[][] = [];
  for (let index = 0; index < unique.length; index += size) {
    chunks.push(unique.slice(index, index + size));
  }
  return chunks;
}

/** The CDN file names are ids, so the grid names a file by its folder and type instead. */
export function mediaTitle(media: Pick<Media, "type" | "folderPath">): string {
  const kind = media.type === "VIDEO" ? "Video" : "Image";
  const folder = media.folderPath?.split("/").pop();
  return folder ? `${kind} in ${folder}` : kind;
}
