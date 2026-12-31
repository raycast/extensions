import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { lstat, mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, isAbsolute, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const MAX_TEXT_BYTES = 64 * 1024;
const MAX_THUMBNAIL_BYTES = 256 * 1024;
const THUMBNAIL_PROCESS_OPTIONS = { timeout: 2_000, maxBuffer: 16 * 1024, killSignal: "SIGKILL" } as const;

export type ThumbnailOptions = { compact?: boolean };

const GRID_ICON_ONLY_EXTENSIONS = new Set([".dmg", ".htm", ".html", ".hwp"]);
const FILE_ICON_SCRIPT = `
  ObjC.import("AppKit");
  ObjC.import("CoreGraphics");
  function run([path, pixels]) {
    const size = Number(pixels);
    const icon = $.NSWorkspace.sharedWorkspace.iconForFile(path);
    icon.setSize($.NSMakeSize(size, size));
    const properties = $.NSDictionary.dictionary;
    const image = icon.CGImageForProposedRectContextHints(null, $.NSGraphicsContext.currentContext, properties);
    const bitmap = $.CGBitmapContextCreate(null, size, size, 8, 0,
      $.CGColorSpaceCreateDeviceRGB(), $.kCGImageAlphaPremultipliedLast);
    $.CGContextSetInterpolationQuality(bitmap, $.kCGInterpolationHigh);
    $.CGContextDrawImage(bitmap, $.CGRectMake(0, 0, size, size), image);
    const representation = $.NSBitmapImageRep.alloc.initWithCGImage($.CGBitmapContextCreateImage(bitmap));
    const png = representation.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, properties);
    return ObjC.unwrap(png.base64EncodedStringWithOptions(0));
  }
`;

async function openRegularFile(path: string) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    if ((await file.stat()).isFile()) return file;
  } catch (error) {
    await file.close();
    throw error;
  }
  await file.close();
  return undefined;
}

async function readPrefix(path: string, capacity: number): Promise<Buffer | undefined> {
  const file = await openRegularFile(path);
  if (!file) return undefined;
  try {
    const buffer = Buffer.alloc(capacity);
    let length = 0;
    while (length < capacity) {
      const { bytesRead } = await file.read(buffer, length, capacity - length, length);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    return buffer.subarray(0, length);
  } finally {
    await file.close();
  }
}

/** Reads a bounded preview with the Raycast process's macOS permissions. */
export async function readTextPreview(path: string): Promise<{ text: string; truncated: boolean } | undefined> {
  if (!isAbsolute(path)) return undefined;
  try {
    const bytes = await readPrefix(path, MAX_TEXT_BYTES + 1);
    if (!bytes || bytes.subarray(0, 8192).includes(0)) return undefined;
    const truncated = bytes.length > MAX_TEXT_BYTES;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, MAX_TEXT_BYTES), {
      stream: truncated,
    });
    return { text, truncated };
  } catch {
    return undefined;
  }
}

/** Grid tiles need a sized Finder icon when Quick Look has no useful content preview. */
export async function renderGridImage(path: string, maxPixel: number, iconOnly = false): Promise<string | null> {
  if (!isAbsolute(path) || !Number.isInteger(maxPixel) || maxPixel < 40 || maxPixel > 512) return null;
  if (!iconOnly && !GRID_ICON_ONLY_EXTENSIONS.has(extname(path).toLowerCase())) {
    const thumbnail = await renderThumbnail(path, maxPixel, { compact: true });
    if (thumbnail) return thumbnail;
  }
  try {
    await lstat(path);
    const { stdout } = await run(
      "/usr/bin/osascript",
      ["-l", "JavaScript", "-e", FILE_ICON_SCRIPT, path, String(maxPixel)],
      {
        ...THUMBNAIL_PROCESS_OPTIONS,
        maxBuffer: Math.ceil((MAX_THUMBNAIL_BYTES * 4) / 3) + 4,
      },
    );
    const encoded = stdout.trim();
    const bytes = Buffer.from(encoded, "base64");
    return encoded.startsWith("iVBORw0KGgo") && bytes.length <= MAX_THUMBNAIL_BYTES
      ? `data:image/png;base64,${encoded}`
      : null;
  } catch {
    return null;
  }
}

/** Quick Look runs from Raycast and only receives a path Raycast could open for reading. */
export async function renderThumbnail(
  path: string,
  maxPixel: number,
  { compact = false }: ThumbnailOptions = {},
): Promise<string | null> {
  if (!isAbsolute(path) || !Number.isInteger(maxPixel) || maxPixel < 40 || maxPixel > 512) return null;
  let output: string | undefined;
  try {
    const source = await openRegularFile(path);
    if (!source) return null;
    await source.close();
    output = await mkdtemp(join(tmpdir(), "voyager-preview-"));
    // -x asks quicklookd, which draws text documents as a light page like Finder. The local renderer follows dark mode and draws an unreadable dark page.
    await run("/usr/bin/qlmanage", ["-t", "-x", "-s", String(maxPixel), "-o", output, path], THUMBNAIL_PROCESS_OPTIONS);
    const pngPath = join(output, `${basename(path)}.png`);
    const png = await readPrefix(pngPath, MAX_THUMBNAIL_BYTES + 1);
    if (!png?.length) return null;
    if (png.length <= MAX_THUMBNAIL_BYTES) return `data:image/png;base64,${png.toString("base64")}`;
    if (!compact) return null;

    return await compactGridThumbnail(path, pngPath, output);
  } catch {
    return null;
  } finally {
    if (output) {
      try {
        await rm(output, { recursive: true, force: true });
      } catch {
        // The OS also reclaims this temporary directory.
      }
    }
  }
}

async function compactGridThumbnail(sourcePath: string, pngPath: string, output: string): Promise<string | null> {
  const deadline = performance.now() + THUMBNAIL_PROCESS_OPTIONS.timeout;
  const runSips = (args: string[]) =>
    run("/usr/bin/sips", args, {
      ...THUMBNAIL_PROCESS_OPTIONS,
      timeout: Math.max(1, Math.floor(deadline - performance.now())),
    });
  const metadata = await runSips(["-g", "hasAlpha", sourcePath]).catch(() => undefined);
  const opaque = metadata?.stdout.split("\n").some((line) => line.trim() === "hasAlpha: no");

  // Keep the resolution for opaque photos and preserve transparency when the source can have it.
  const smallerPng = { filename: "compact.png", format: "png", args: ["-Z", "240"] };
  const jpegAttempts = ["85", "70"].map((quality) => ({
    filename: `compact-${quality}.jpg`,
    format: "jpeg",
    args: ["-s", "format", "jpeg", "-s", "formatOptions", quality],
  }));
  const attempts = opaque ? [...jpegAttempts, smallerPng] : [smallerPng];
  for (const { filename, format, args } of attempts) {
    if (performance.now() >= deadline) break;
    const target = join(output, filename);
    const converted = await runSips([...args, pngPath, "--out", target]).catch(() => undefined);
    if (!converted) continue;
    const bytes = await readPrefix(target, MAX_THUMBNAIL_BYTES + 1);
    if (bytes?.length && bytes.length <= MAX_THUMBNAIL_BYTES) {
      return `data:image/${format};base64,${bytes.toString("base64")}`;
    }
  }
  return null;
}
