import type { WebsiteJobSpec } from "./jobs/files.js";
import { isMarkdownMode } from "./filetype.js";

// Parts of a download that Fast Download and Download Links build alike from preferences.

/** What a video or audio download is called in the history: `1080p · MP4`, `Best · MKV`, `MP3`. */
export function videoFormatLabel(o: {
  mediaType: "video" | "audio";
  quality: string;
  container: string;
  audioFormat: string;
}): string {
  if (o.mediaType === "audio") return o.audioFormat.toUpperCase();
  const quality = o.quality === "best" ? "Best" : o.quality === "smallest" ? "Smallest" : `${o.quality}p`;
  return `${quality} · ${o.container.toUpperCase()}`;
}

/** How a webpage is saved for the `Webpage: Save Mode` preference: as Markdown, or as HTML through monolith. */
export function webpageSave(o: {
  mode: string;
  markdownImages: boolean;
  monolithPath: string;
  idleMs: number;
}): WebsiteJobSpec["save"] {
  return isMarkdownMode(o.mode)
    ? { mode: "markdown", localImages: o.markdownImages }
    : { mode: "html", binaryPath: o.monolithPath, noJavaScript: o.mode === "lightweight", idleMs: o.idleMs };
}
