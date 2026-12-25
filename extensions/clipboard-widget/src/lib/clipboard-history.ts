import { Clipboard, Icon, Image } from "@raycast/api";
import path from "path";

export const CLIPBOARD_HISTORY_MAX_OFFSET = 5;

const PREVIEW_LENGTH = 140;
const WIDGET_TITLE_LENGTH = 72;

/** Same groups as Raycast Clipboard History: Text, Images, Files, Links, Emails, Colors. */
export type ClipKind = "text" | "image" | "file" | "link" | "email" | "color";

export type ClipboardClip = {
  id: string;
  offset: number;
  kind: ClipKind;
  title: string;
  detail: string;
  copyValue: string | Clipboard.Content;
  pasteValue: string;
};

const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "heic",
  "heif",
  "tif",
  "tiff",
  "bmp",
  "ico",
  "avif",
  "svg",
]);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LINK_PATTERN = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+$/i;
const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const CSS_COLOR_PATTERN = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([^)]+\)$/i;

export function truncatePreview(text: string, max: number): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  if (!oneLine) return "";
  if (oneLine.length <= max) return oneLine;
  return `${oneLine.slice(0, Math.max(0, max - 1))}…`;
}

function fileExtension(file: string): string {
  const base = path.basename(file);
  const dot = base.lastIndexOf(".");
  return dot >= 0 ? base.slice(dot + 1).toLowerCase() : "";
}

/** Classifies a whole clipboard string the way Raycast Clipboard History does. */
function kindForText(text: string): ClipKind {
  const value = text.trim();
  if (EMAIL_PATTERN.test(value)) return "email";
  if (LINK_PATTERN.test(value)) return "link";
  if (HEX_COLOR_PATTERN.test(value) || CSS_COLOR_PATTERN.test(value)) return "color";
  return "text";
}

function clipFromRead(offset: number, read: Clipboard.ReadContent): ClipboardClip | null {
  const file = "file" in read ? read.file : undefined;
  if (file) {
    const base = path.basename(file);
    const kind: ClipKind = IMAGE_EXTENSIONS.has(fileExtension(file)) ? "image" : "file";
    return {
      id: `clip-${offset}`,
      offset,
      kind,
      title: truncatePreview(base, WIDGET_TITLE_LENGTH) || (kind === "image" ? "Image" : "File"),
      detail: file,
      copyValue: { file },
      pasteValue: file,
    };
  }

  const html = "html" in read ? read.html : undefined;
  const text = "text" in read ? read.text : undefined;
  const plain = text ?? (html ? html.replace(/<[^>]+>/g, " ") : undefined);
  if (!plain?.trim()) return null;

  const kind = kindForText(plain);
  const preview = truncatePreview(plain, PREVIEW_LENGTH);
  return {
    id: `clip-${offset}`,
    offset,
    kind,
    title: truncatePreview(plain, WIDGET_TITLE_LENGTH) || "Text",
    detail: preview,
    copyValue: text ?? html ?? plain,
    pasteValue: text ?? plain,
  };
}

async function readClipAtOffset(offset: number): Promise<ClipboardClip | null> {
  try {
    const read = await Clipboard.read({ offset });
    return clipFromRead(offset, read);
  } catch {
    // An out-of-range or unavailable history slot rejects. Treat that as the
    // end of the list so the widget refresh can still finish.
    return null;
  }
}

/** Loads Raycast clipboard history slots 0 (current) through 5. Stops at the first empty offset. */
export async function fetchRecentClips(): Promise<ClipboardClip[]> {
  const clips: ClipboardClip[] = [];

  for (let offset = 0; offset <= CLIPBOARD_HISTORY_MAX_OFFSET; offset++) {
    const clip = await readClipAtOffset(offset);
    if (!clip) {
      break;
    }
    clips.push(clip);
  }

  return clips;
}

/** Icons match the Clipboard History filters. */
export function iconForKind(kind: ClipKind): Image.ImageLike {
  switch (kind) {
    case "image":
      return Icon.Image;
    case "file":
      return Icon.Document;
    case "link":
      return Icon.Link;
    case "email":
      return Icon.AtSymbol;
    case "color":
      return Icon.Pencil;
    default:
      return Icon.Text;
  }
}

export function labelForKind(kind: ClipKind): string {
  switch (kind) {
    case "image":
      return "Image";
    case "file":
      return "File";
    case "link":
      return "Link";
    case "email":
      return "Email";
    case "color":
      return "Color";
    default:
      return "Text";
  }
}
