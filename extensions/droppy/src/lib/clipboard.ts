import { Icon, Image } from "@raycast/api";
import { getFavicon } from "@raycast/utils";
import path from "node:path";
import { CallOptions, callTool, tool } from "./droppy";
import { cacheImage } from "./images";
import { tinted } from "./theme";

export type ClipType = "text" | "image" | "file" | "url" | "color" | "object";

/** One row of `clipboard_search`. */
export type ClipSummary = {
  id: string;
  type: ClipType;
  title: string;
  preview: string | null;
  date: string | null;
  source_app: string | null;
  is_pinned: boolean;
  is_favorite: boolean;
  tag: string | null;
  has_image: boolean;
  file_paths?: string[];
  hidden?: boolean;
};

export type ClipPage = { total: number; has_more?: boolean; items: ClipSummary[] };

/** `clipboard_get_item`: the summary without its preview, plus the full content. */
export type ClipDetail = Omit<ClipSummary, "preview"> & {
  content?: string | null;
  clipped?: boolean;
  length?: number;
  url?: string | null;
  hex?: string | null;
  rgb?: string | null;
  exists?: boolean;
  is_directory?: boolean;
  size_bytes?: number;
  ocr_text?: string;
  image?: { mime_type: string; width: number; height: number; original_width: number; original_height: number };
  image_error?: string;
  note?: string;
  /** Where the extension cached the image Droppy returned. */
  imagePath?: string;
};

export const TYPE_LABEL: Record<ClipType, string> = {
  text: "Text",
  image: "Image",
  file: "File",
  url: "Link",
  color: "Color",
  object: "App Clip",
};

export type ClipFilter = "all" | "pinned" | "favorites" | ClipType;

export function searchArgs(query: string, filter: ClipFilter, limit = 100) {
  const trimmed = query.trim();
  return {
    query: trimmed || undefined,
    type: ["text", "image", "file", "url", "color", "object"].includes(filter) ? filter : undefined,
    pinned_only: filter === "pinned" || undefined,
    favorites_only: filter === "favorites" || undefined,
    limit,
  };
}

export function searchClips(query: string, filter: ClipFilter, limit = 100, options?: CallOptions) {
  return tool<ClipPage>("clipboard_search", searchArgs(query, filter, limit), options);
}

export async function getClip(id: string): Promise<ClipDetail> {
  const result = await callTool<ClipDetail>("clipboard_get_item", { id, max_chars: 20_000 });
  const detail = { ...result.data };
  const image = result.images[0];
  if (image) detail.imagePath = cacheImage("clipboard", id, image.data, image.mimeType);
  return detail;
}

export function filePath(clip: Pick<ClipSummary, "file_paths" | "type"> & { content?: string | null }) {
  return clip.file_paths?.[0] ?? (clip.type === "file" ? (clip.content ?? undefined) : undefined);
}

export function isLikelyURL(text: string | null | undefined): text is string {
  return !!text && /^https?:\/\/\S+$/i.test(text.trim());
}

/** A Raycast icon that says what a clip is: a favicon, a file's own icon, the color itself. */
export function clipIcon(clip: ClipSummary): Image.ImageLike {
  if (clip.hidden) return tinted(Icon.EyeDisabled);
  switch (clip.type) {
    case "url":
      return isLikelyURL(clip.preview) ? getFavicon(clip.preview, { fallback: Icon.Link }) : tinted(Icon.Link);
    case "color":
      // The exact color, without Raycast's contrast adjustment for dark mode.
      return clip.preview
        ? {
            source: Icon.CircleFilled,
            tintColor: { light: clip.preview, dark: clip.preview, adjustContrast: false },
          }
        : tinted(Icon.Circle);
    case "file": {
      const file = filePath(clip);
      return file ? { fileIcon: file } : tinted(Icon.Document);
    }
    case "image":
      return tinted(Icon.Image);
    case "object":
      return tinted(Icon.Box);
    default:
      return tinted(Icon.Text);
  }
}

/** The line a clip is listed under: its first line of text, a file's name, an address. */
export function clipTitle(clip: ClipSummary): string {
  if (clip.hidden) return clip.title;
  if (clip.type === "file") {
    const file = filePath(clip);
    if (file) return path.basename(file);
  }
  const text = (clip.type === "text" || clip.type === "url" ? clip.preview : null) ?? clip.title;
  const firstLine =
    text
      .split("\n")
      .map((line) => line.trim())
      .find(Boolean) ?? clip.title;
  return firstLine.length > 120 ? `${firstLine.slice(0, 119)}…` : firstLine;
}

export const CODE_APPS = new Set([
  "Xcode",
  "Visual Studio Code",
  "Code",
  "Cursor",
  "Zed",
  "Nova",
  "Sublime Text",
  "Terminal",
  "iTerm2",
  "Ghostty",
  "Warp",
  "WebStorm",
  "IntelliJ IDEA",
  "Android Studio",
  "Claude Code",
]);

export function looksLikeCode(text: string, sourceApp: string | null | undefined): boolean {
  if (sourceApp && CODE_APPS.has(sourceApp)) return true;
  const lines = text.split("\n");
  if (lines.length < 2) return /^[\w.$]+\(.*\);?$/.test(text.trim()) || /^\s*(const|let|var|func|import)\s/.test(text);
  const codeish = lines.filter((line) =>
    /[{};]\s*$|^\s{2,}\S|=>|^\s*(\/\/|#include|import |func |def |return )/.test(line),
  );
  return codeish.length / lines.length > 0.4;
}
