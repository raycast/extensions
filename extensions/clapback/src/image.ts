// Getting the picture to reply to (a screen selection or the clipboard) and shrinking it for /analyze, with the
// tools macOS already has (screencapture, sips, AppleScript), so the extension needs no native modules.

import { Clipboard, environment } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const IMAGE_EXT = /\.(png|jpe?g|heic|tiff?|gif|webp|bmp)$/i;

/** A folder in the extension's support directory, created if needed. */
export function dir(name: string): string {
  const d = join(environment.supportPath, name);
  mkdirSync(d, { recursive: true });
  return d;
}

/** Deletes all but the newest `keep` files in `d`, so memes and screenshots don't pile up. */
export function prune(d: string, keep: number) {
  const files = readdirSync(d)
    .map((f) => join(d, f))
    .map((f) => ({ f, t: statSync(f).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  for (const { f } of files.slice(keep)) rmSync(f, { force: true });
}

const stamp = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/** Lets the user select part of the screen (Esc cancels → null). Needs Screen Recording access for Raycast. */
export async function captureScreen(): Promise<string | null> {
  const d = dir("captures");
  prune(d, 20);
  const out = join(d, `${stamp()}.png`);
  await run("/usr/sbin/screencapture", ["-i", "-x", out]);
  return existsSync(out) ? out : null;
}

/** The image on the clipboard as a file: a copied image file, or image data (a screenshot copied with ⌃). */
export async function clipboardImage(): Promise<string | null> {
  const { file } = await Clipboard.read();
  if (file) {
    const path = file.startsWith("file://") ? fileURLToPath(file) : file;
    if (IMAGE_EXT.test(path) && existsSync(path)) return path;
  }
  const d = dir("captures");
  prune(d, 20);
  for (const [cls, ext] of [
    ["PNGf", "png"],
    ["TIFF", "tiff"],
  ]) {
    const out = join(d, `${stamp()}.${ext}`);
    try {
      await runAppleScript(
        `on run argv
  set f to open for access (POSIX file (item 1 of argv)) with write permission
  try
    write (the clipboard as «class ${cls}») to f
    close access f
  on error
    close access f
    error "no image"
  end try
end run`,
        [out],
      );
      if (existsSync(out) && statSync(out).size > 0) return out;
    } catch {
      /* not this kind of image */
    }
    rmSync(out, { force: true });
  }
  return null;
}

/** The picture as a base64 JPEG at most 1280px on its long side, like the web app sends. */
export async function toAnalyzeJpeg(path: string): Promise<string> {
  const out = join(dir("captures"), `${stamp()}-small.jpg`);
  // -Z also enlarges, so only pass it for pictures bigger than 1280px.
  const { stdout } = await run("/usr/bin/sips", ["-g", "pixelWidth", "-g", "pixelHeight", path]);
  const side = Math.max(...[...stdout.matchAll(/pixel(?:Width|Height): (\d+)/g)].map((m) => Number(m[1])), 0);
  const resize = side > 1280 ? ["-Z", "1280"] : [];
  await run("/usr/bin/sips", ["-s", "format", "jpeg", "-s", "formatOptions", "80", ...resize, path, "--out", out]);
  const data = await readFile(out);
  rmSync(out, { force: true });
  return data.toString("base64");
}
