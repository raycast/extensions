import { basename } from "node:path";
import { sanitizeForFileName } from "../validation/filename";

export interface ClipboardSnapshot {
  text?: string;
  html?: string;
  /** Absolute path of a copied file or folder. */
  file?: string;
  /** True when the pasteboard holds raw image data (a screenshot), with no file reference. */
  hasImage?: boolean;
}

export type Detection =
  | { kind: "file"; path: string; extension: string }
  | { kind: "image"; extension: "png" }
  | { kind: "html"; extension: "html"; content: string }
  | { kind: "json"; extension: "json"; content: string }
  | { kind: "url"; extension: "webloc"; url: string }
  | { kind: "markdown"; extension: "md"; content: string }
  | { kind: "text"; extension: "txt"; content: string }
  | { kind: "empty" };

export const KIND_LABELS: Record<Detection["kind"], string> = {
  file: "Copied file",
  image: "Image",
  html: "HTML",
  json: "JSON",
  url: "Web link",
  markdown: "Markdown",
  text: "Plain text",
  empty: "Empty",
};

const MARKDOWN_SIGNALS: readonly RegExp[] = [
  /^#{1,6}\s+\S/m, // heading
  /^\s*(?:[-*+]|\d+\.)\s+\S/m, // list item
  /^\s*```/m, // code fence
  /\[[^\]\n]+\]\([^)\s]+\)/, // link
  /(?:\*\*|__)[^*_\n]+(?:\*\*|__)/, // bold
  /^>\s+\S/m, // blockquote
  /^\s*\|.+\|\s*$/m, // table row
];

export function markdownSignalCount(text: string): number {
  return MARKDOWN_SIGNALS.filter((re) => re.test(text)).length;
}

export function looksLikeHtmlDocument(text: string): boolean {
  const trimmed = text.trimStart().slice(0, 512).toLowerCase();
  return (
    trimmed.startsWith("<!doctype html") ||
    trimmed.startsWith("<html") ||
    /^<(?:head|body|div|section|article|main|table|svg)[\s>]/.test(trimmed)
  );
}

export function parseJsonContainer(text: string): boolean {
  const trimmed = text.trim();
  if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) {
    return false;
  }
  try {
    const value = JSON.parse(trimmed) as unknown;
    return typeof value === "object" && value !== null;
  } catch {
    return false;
  }
}

export function parseStandaloneUrl(text: string): string | undefined {
  const trimmed = text.trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) {
    return undefined;
  }
  try {
    const url = new URL(trimmed);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Decides what kind of file the clipboard should become. Priority:
 * copied file → raw image → HTML markup → JSON object/array → lone URL → Markdown (2+ signals) → text.
 *
 * A rich-text copy from a browser carries an HTML representation next to plain text; that becomes
 * text (or Markdown/JSON), not HTML. HTML wins only when the plain text itself is markup or is missing.
 */
export function detectClipboard(snapshot: ClipboardSnapshot): Detection {
  if (snapshot.file) {
    const ext = basename(snapshot.file).includes(".") ? (snapshot.file.split(".").pop() ?? "").toLowerCase() : "";
    return { kind: "file", path: snapshot.file, extension: ext };
  }
  if (snapshot.hasImage) {
    return { kind: "image", extension: "png" };
  }

  const text = snapshot.text ?? "";
  const hasText = text.trim().length > 0;

  if (hasText && looksLikeHtmlDocument(text)) {
    return { kind: "html", extension: "html", content: text };
  }
  if (!hasText && snapshot.html && snapshot.html.trim().length > 0) {
    return { kind: "html", extension: "html", content: snapshot.html };
  }
  if (!hasText) {
    return { kind: "empty" };
  }
  if (parseJsonContainer(text)) {
    return { kind: "json", extension: "json", content: text };
  }
  const url = parseStandaloneUrl(text);
  if (url) {
    return { kind: "url", extension: "webloc", url };
  }
  if (markdownSignalCount(text) >= 2) {
    return { kind: "markdown", extension: "md", content: text };
  }
  return { kind: "text", extension: "txt", content: text };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function weblocContent(url: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>URL</key>
\t<string>${escapeXml(url)}</string>
</dict>
</plist>
`;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function timestampName(now: Date = new Date()): string {
  return `Clipboard ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} at ${pad(now.getHours())}.${pad(now.getMinutes())}.${pad(now.getSeconds())}`;
}

/** A base name (no extension) suggested from the content: first Markdown heading, URL host, or a timestamp. */
export function suggestBaseName(detection: Detection, now: Date = new Date()): string {
  switch (detection.kind) {
    case "markdown": {
      const heading = /^#{1,6}\s+(.+)$/m.exec(detection.content)?.[1];
      return (heading && sanitizeForFileName(heading)) ?? timestampName(now);
    }
    case "url": {
      const host = new URL(detection.url).hostname.replace(/^www\./, "");
      return sanitizeForFileName(host) ?? timestampName(now);
    }
    case "file":
      return basename(detection.path);
    default:
      return timestampName(now);
  }
}
