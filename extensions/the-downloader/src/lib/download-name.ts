import fs from "node:fs";
import path from "node:path";
import { safeDeviceName } from "./platform-paths.js";

// The name a downloaded file is saved under, from what the server says and from its address. One set of rules for the
// files a page links to (`linkedFileName`) and for a direct file: never a path separator, a leading dot, a Windows
// reserved name, or more than MAX_NAME_BYTES. Worker-safe.

/** Characters no file name may hold on Windows (which covers macOS too), and control characters. */
// eslint-disable-next-line no-control-regex
const UNSAFE = /[<>:"/\\|?*\u0000-\u001f\u007f]+/g;
/**
 * Characters a name shows nothing for, or that turn the text around: `invoice\u202Efdp.exe` would read as
 * `invoiceexe.pdf`. Removed outright.
 */
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\u061C\uFEFF]/g;
/** Leaves room in a 255-byte file name for a ` (99)` copy number and a `.part` while it downloads. */
export const MAX_NAME_BYTES = 200;

/**
 * `raw` as a safe file name, its extension kept (lowercased); `fallback` when nothing of the stem is left. A path
 * separator becomes a space and leading dots go, so `../../x.pdf` is `x.pdf` and `.bashrc` is `bashrc`.
 */
export function safeFileName(text: string, fallback = "file"): string {
  const raw = text.replace(INVISIBLE, "");
  const ext = path.extname(raw);
  let safeExt = ext.replace(UNSAFE, "").replace(/\s+/g, "").toLowerCase();
  // An extension is a dot and a few characters; anything longer is part of the name.
  if (safeExt.length > 16 || safeExt === ".") safeExt = "";
  return `${safeStem(raw.slice(0, raw.length - ext.length), MAX_NAME_BYTES - Buffer.byteLength(safeExt)) || fallback}${safeExt}`;
}

/** `text` as a safe folder name. It has no extension: a dot in it (`Team A vs. Team B`) is part of the name. */
export function safeFolderName(text: string, fallback = "folder"): string {
  return safeStem(text.replace(INVISIBLE, ""), MAX_NAME_BYTES) || fallback;
}

function safeStem(text: string, maxBytes: number): string {
  let stem = text
    .replace(UNSAFE, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[. ]+|[. ]+$/g, "");
  // Cut on a code point, within the bytes a file name may have.
  while (stem && Buffer.byteLength(stem, "utf8") > maxBytes) stem = [...stem].slice(0, -1).join("");
  // Windows keeps these names for devices, whatever the extension.
  return safeDeviceName(stem);
}

/** A link's last path segment, decoded; "" when it has none. */
export function lastSegment(address: URL): string {
  const raw = address.pathname.split("/").filter(Boolean).pop() ?? "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Decode an RFC 5987 `charset'lang'value`; undefined when it can't be read. */
function extValue(value: string): string | undefined {
  const match = /^([^']*)'[^']*'(.*)$/.exec(value.trim());
  if (!match) return undefined;
  const charset = match[1].toLowerCase();
  try {
    if (charset === "utf-8" || charset === "") return decodeURIComponent(match[2]);
    if (charset === "iso-8859-1") {
      return match[2].replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * The file name a `Content-Disposition` header gives: `filename*=` (RFC 5987) first, then `filename=`, quoted or
 * not. Undefined when it names none. The name is as sent: `safeFileName` makes it safe.
 */
export function dispositionName(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const params = new Map<string, string>();
  // Parameters after the first `;`, each `name=value` with a quoted value that may hold `;`.
  const re = /;\s*([^\s=;]+)\s*=\s*("(?:[^"\\]|\\.)*"|[^;]*)/g;
  for (let match = re.exec(header); match; match = re.exec(header)) {
    const name = match[1].toLowerCase();
    let value = match[2].trim();
    if (value.startsWith('"')) value = value.slice(1, -1).replace(/\\(.)/g, "$1");
    if (!params.has(name)) params.set(name, value);
  }
  const extended = params.get("filename*");
  const decoded = extended !== undefined ? extValue(extended) : undefined;
  if (decoded?.trim()) return decoded;
  const plain = params.get("filename");
  return plain?.trim() ? plain : undefined;
}

/** Extensions for the content types that say what a file is; `application/octet-stream` says nothing. */
const TYPE_EXTENSIONS: Record<string, string> = {
  "application/pdf": ".pdf",
  "application/zip": ".zip",
  "application/x-zip-compressed": ".zip",
  "application/gzip": ".gz",
  "application/x-gzip": ".gz",
  "application/x-tar": ".tar",
  "application/x-7z-compressed": ".7z",
  "application/vnd.rar": ".rar",
  "application/x-rar-compressed": ".rar",
  "application/x-bzip2": ".bz2",
  "application/x-xz": ".xz",
  "application/zstd": ".zst",
  "application/epub+zip": ".epub",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/vnd.ms-excel": ".xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/vnd.ms-powerpoint": ".ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
  "application/vnd.oasis.opendocument.text": ".odt",
  "application/vnd.oasis.opendocument.spreadsheet": ".ods",
  "application/vnd.oasis.opendocument.presentation": ".odp",
  "application/rtf": ".rtf",
  "application/x-apple-diskimage": ".dmg",
  "application/x-iso9660-image": ".iso",
  "application/vnd.android.package-archive": ".apk",
  "application/x-msdownload": ".exe",
  "application/x-msi": ".msi",
  "application/x-debian-package": ".deb",
  "application/x-rpm": ".rpm",
  "application/json": ".json",
  "application/xml": ".xml",
  "text/csv": ".csv",
  "text/tab-separated-values": ".tsv",
  "text/plain": ".txt",
  "text/markdown": ".md",
  "text/vtt": ".vtt",
  "application/x-subrip": ".srt",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/avif": ".avif",
  "image/heic": ".heic",
  "image/bmp": ".bmp",
  "image/tiff": ".tif",
  "image/svg+xml": ".svg",
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
  "video/x-matroska": ".mkv",
  "video/x-msvideo": ".avi",
  "audio/mpeg": ".mp3",
  "audio/mp4": ".m4a",
  "audio/x-m4a": ".m4a",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/flac": ".flac",
  "audio/ogg": ".ogg",
  "audio/opus": ".opus",
  "font/ttf": ".ttf",
  "font/otf": ".otf",
  "font/woff": ".woff",
  "font/woff2": ".woff2",
};

/** The extension a content type names (`.pdf`), or "" when it names none. */
export function extensionForType(contentType: string): string {
  return TYPE_EXTENSIONS[contentType.split(";")[0].trim().toLowerCase()] ?? "";
}

/**
 * The name a downloaded file is saved under: what `Content-Disposition` names, else the last path segment of the
 * address that answered when it has an extension, else that of the link, else `download`. A name without an extension
 * gets the content type's, when that says one. Always safe (see `safeFileName`).
 */
export function downloadFileName(o: { disposition?: string; answered: URL; link: URL; contentType: string }): string {
  const fromHeader = dispositionName(o.disposition);
  const answered = lastSegment(o.answered);
  const linked = lastSegment(o.link);
  const raw = fromHeader ?? (path.extname(answered) ? answered : linked || answered);
  let name = safeFileName(raw, "download");
  if (!path.extname(name)) name += extensionForType(o.contentType);
  return name;
}

/**
 * `folder/name`, or `folder/name (2).ext`, `(3)`… when that name, or its `.part` while it downloads, is taken: a
 * download never writes over a file that is there. `exists` is for tests.
 */
export function freeFilePath(
  folder: string,
  name: string,
  exists: (p: string) => boolean = (p) => fs.existsSync(p),
): string {
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  for (let n = 1; ; n++) {
    const candidate = path.join(folder, n === 1 ? name : `${stem} (${n})${ext}`);
    if (!exists(candidate) && !exists(`${candidate}.part`)) return candidate;
  }
}
