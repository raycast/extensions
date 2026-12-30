import type { FileJobSpec, WebsiteJobSpec } from "./jobs/files.js";
import { isMarkdownMode, saveModeLabel } from "./filetype.js";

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

/**
 * How Fast Download and Download Links save a web page from the saved defaults: the mode, its folder (Markdown notes
 * go to Webpage: Markdown Folder), the linked files and the words. A direct file job carries it as its fallback for a
 * link that turns out to be a page (`FileJobSpec.page`), and a webpage job is built from it.
 */
export function defaultPageSave(o: {
  mode: string;
  markdownImages: boolean;
  linkedFiles: boolean;
  monolithPath: string;
  idleMs: number;
  folder: string;
  markdownFolder: string;
}): NonNullable<FileJobSpec["page"]> {
  return {
    folder: isMarkdownMode(o.mode) ? o.markdownFolder : o.folder,
    format: saveModeLabel(o.mode),
    save: webpageSave(o),
    linked: o.linkedFiles ? {} : undefined,
    titles: { done: "Saved", failed: "Save Failed" },
  };
}
