import { environment } from "@raycast/api";
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";

/** A folder in the extension's support directory, created on first use. */
export function supportFolder(name: string): string {
  const folder = path.join(environment.supportPath, name);
  if (!existsSync(folder)) mkdirSync(folder, { recursive: true });
  return folder;
}

/** A local file as a Markdown image, at a fixed height so the detail panel keeps its rhythm. */
export function markdownImage(filePath: string, height = 240, alt = "") {
  // pathToFileURL also escapes "#", "?" and "(" in file names, which would end the link early.
  const url = pathToFileURL(filePath).href.replace(/\(/g, "%28").replace(/\)/g, "%29");
  return `![${alt}](${url}?raycast-height=${height})`;
}

const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/tiff": "tiff",
};

/**
 * Writes base64 image data Droppy returned to `folder/key.ext` once, and
 * reuses it after, so a list that re-renders never rewrites the same file.
 * Keeps the folder to the newest `keep` files.
 */
export function cacheImage(folderName: string, key: string, data: string, mimeType: string, keep = 200): string {
  const folder = supportFolder(folderName);
  const file = path.join(folder, `${key.replace(/[^\w.-]/g, "_")}.${EXTENSIONS[mimeType] ?? "png"}`);
  if (!existsSync(file)) {
    writeFileSync(file, Buffer.from(data, "base64"));
    prune(folder, keep);
  }
  return file;
}

function prune(folder: string, keep: number) {
  try {
    const files = readdirSync(folder)
      .map((name) => path.join(folder, name))
      .map((file) => ({ file, time: statSync(file).mtimeMs }))
      .sort((a, b) => b.time - a.time);
    for (const { file } of files.slice(keep)) unlinkSync(file);
  } catch {
    // A cache that could not be trimmed is still a cache.
  }
}

// MARK: - Color swatches

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Parses #RGB, #RRGGBB or #RRGGBBAA. */
export function parseHex(hex: string): [number, number, number, number] | undefined {
  const value = hex.trim().replace(/^#/, "");
  const full =
    value.length === 3
      ? value
          .split("")
          .map((c) => c + c)
          .join("")
      : value;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(full)) return undefined;
  const n = (i: number) => parseInt(full.slice(i, i + 2), 16);
  return [n(0), n(2), n(4), full.length === 8 ? n(6) : 255];
}

/**
 * A rounded swatch of `hex` as a PNG (anti-aliased corners, transparent
 * outside), written once per color: Markdown has no colored boxes of its own.
 */
export function colorSwatch(hex: string, width = 640, height = 300, radius = 40): string | undefined {
  const rgba = parseHex(hex);
  if (!rgba) return undefined;
  const folder = supportFolder("swatches");
  const file = path.join(folder, `${rgba.map((v) => v.toString(16).padStart(2, "0")).join("")}.png`);
  if (existsSync(file)) return file;

  const [r, g, b, a] = rgba;
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < width; x++) {
      const coverage = cornerCoverage(x + 0.5, y + 0.5, width, height, radius);
      const offset = y * stride + 1 + x * 4;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      raw[offset + 3] = Math.round(a * coverage);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(file, png);
  return file;
}

function cornerCoverage(x: number, y: number, width: number, height: number, radius: number): number {
  const cx = x < radius ? radius : x > width - radius ? width - radius : x;
  const cy = y < radius ? radius : y > height - radius ? height - radius : y;
  if (cx === x || cy === y) return 1;
  const distance = Math.hypot(x - cx, y - cy);
  return Math.max(0, Math.min(1, radius + 0.5 - distance));
}
