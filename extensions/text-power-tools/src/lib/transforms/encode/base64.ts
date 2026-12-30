import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeBase64Strict, mapEachLinePreserveEol } from "./shared";

export type Base64Alphabet = "standard" | "base64url";
export type Base64Mode = "base64" | "imageToDataUri";

export interface Base64Options {
  alphabet?: Base64Alphabet;
  padding?: boolean;
  mode?: Base64Mode;
}

const MAX_IMAGE_FILE_BYTES = 10 * 1024 * 1024;
const IMAGE_MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".bmp": "image/bmp",
  ".avif": "image/avif",
};

function normalizeLocalFilePath(raw: string): string {
  let trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (trimmed.startsWith("file://")) {
    return fileURLToPath(trimmed);
  }
  return resolve(trimmed);
}

function imageFileToDataUri(rawPath: string): string {
  const filePath = normalizeLocalFilePath(rawPath);
  if (!existsSync(filePath)) {
    throw new Error(`Image file not found: "${filePath}"`);
  }
  const stat = statSync(filePath);
  if (!stat.isFile()) {
    throw new Error(`Path is not a file: "${filePath}"`);
  }
  const ext = extname(filePath).toLowerCase();
  const mime = IMAGE_MIME_BY_EXT[ext];
  if (!mime) {
    throw new Error(
      `Unsupported image extension "${ext || "(none)"}" for "${filePath}". Supported: ${Object.keys(IMAGE_MIME_BY_EXT).join(", ")}.`,
    );
  }
  if (stat.size > MAX_IMAGE_FILE_BYTES) {
    throw new Error(`Image file exceeds 10 MiB limit (${stat.size} bytes): "${filePath}"`);
  }
  const bytes = readFileSync(filePath);
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

export function convertImagePathsToDataUris(input: string): string {
  const lines = input.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length === 0) {
    throw new Error("Please provide a local image file path.");
  }
  return lines.map(imageFileToDataUri).join("\n");
}

function wrapBase64(encoded: string, lineWidth: number): string {
  if (lineWidth <= 0 || encoded.length <= lineWidth) {
    return encoded;
  }
  const chunks: string[] = [];
  for (let i = 0; i < encoded.length; i += lineWidth) {
    chunks.push(encoded.slice(i, i + lineWidth));
  }
  return chunks.join("\n");
}

function encodeBase64(text: string, lineWidth: number, options: Base64Options): string {
  let encoded = Buffer.from(text, "utf8").toString("base64");
  if (options.alphabet === "base64url") {
    encoded = encoded.replace(/\+/g, "-").replace(/\//g, "_");
  }
  if (options.padding === false) {
    encoded = encoded.replace(/=+$/, "");
  }
  return wrapBase64(encoded, lineWidth);
}

export function transformBase64(
  input: string,
  direction: "encode" | "decode",
  onEachLine: boolean,
  lineWidth = 0,
  options: Base64Options = {},
): string {
  if (options.mode === "imageToDataUri") {
    return convertImagePathsToDataUris(input);
  }
  if (!Number.isInteger(lineWidth) || lineWidth < 0) {
    throw new Error("Line width must be 0 or a positive integer.");
  }
  const fn =
    direction === "encode"
      ? (text: string) => encodeBase64(text, lineWidth, options)
      : (text: string) => decodeBase64Strict(text, true);
  if (!onEachLine) {
    return fn(input);
  }
  return mapEachLinePreserveEol(input, fn);
}
