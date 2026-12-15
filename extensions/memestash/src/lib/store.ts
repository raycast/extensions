/**
 * Pure Node half of the library: safe index writes and the Save Meme pipeline
 * (clipboard source → download → GIF conversion → compression → library).
 *
 * It has no Raycast imports and imports only types, so plain Node can run it
 * without a build step. Callers pass in the library and thumbnail folders,
 * which library.ts resolves from the preferences.
 */
import { execFile } from "child_process";
import { createHash, randomUUID } from "crypto";
import { existsSync, readFileSync } from "fs";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from "fs/promises";
import { tmpdir } from "os";
import { basename, extname, join, resolve } from "path";
import { promisify } from "util";
import type { Manifest, MemeEntry } from "./types";

export const MANIFEST_VERSION = 1;
export const MANIFEST_FILENAME = "index.json";

/** Image extensions we accept into the library. */
export const IMAGE_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".heic",
  ".bmp",
  ".tiff",
  ".tif",
];

export function isImagePath(path: string): boolean {
  const lower = path.toLowerCase();
  return IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * Derive a human display name from a filename: drop the extension, split on any
 * run of non-alphanumeric characters, and capitalize each word's first letter.
 * Existing inner capitals are preserved, so "Chris-Pratt-ParksAndRec-excited.png"
 * becomes "Chris Pratt ParksAndRec Excited".
 */
export function nameFromFilename(fileName: string): string {
  return basename(fileName, extname(fileName))
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function sha256(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

/** Pick a destination basename, avoiding clobbering an unrelated existing file. */
export function uniqueDestName(
  dir: string,
  srcBasename: string,
  hash: string,
): string {
  const ext = extname(srcBasename);
  const stem = basename(srcBasename, ext);
  const preferred = `${stem}${ext}`;
  if (!existsSync(join(dir, preferred))) return preferred;

  const hashedStem = `${stem}-${hash.slice(0, 8)}`;
  let candidate = `${hashedStem}${ext}`;
  let suffix = 2;
  while (existsSync(join(dir, candidate))) {
    candidate = `${hashedStem}-${suffix}${ext}`;
    suffix++;
  }
  return candidate;
}

// ---------------------------------------------------------------------------
// Manifest

export class DamagedManifestError extends Error {}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Load the manifest, returning an empty one if the file doesn't exist yet.
 * A file that exists but can't be parsed THROWS rather than returning empty:
 * the grid shows the error, and only a write (changeManifest) replaces the
 * file, after it keeps the damaged one as a backup.
 */
export function loadManifest(manifestPath: string): Manifest {
  if (!existsSync(manifestPath)) {
    return { version: MANIFEST_VERSION, items: {} };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch {
    parsed = undefined;
  }
  if (
    !isObject(parsed) ||
    !(parsed.items === undefined || isObject(parsed.items))
  ) {
    throw new DamagedManifestError(
      `Could not parse manifest at ${manifestPath}. Rebuild Index (⌘R) keeps it as a backup and starts a new index.`,
    );
  }
  return {
    version:
      typeof parsed.version === "number" ? parsed.version : MANIFEST_VERSION,
    items: (parsed.items as Manifest["items"] | undefined) ?? {},
  };
}

/** The id of the entry that holds these bytes, as stored or as saved before conversion. */
export function findEntry(
  manifest: Manifest,
  hash: string,
): string | undefined {
  if (manifest.items[hash]) return hash;
  return Object.keys(manifest.items).find(
    (id) => manifest.items[id].sourceHash === hash,
  );
}

const LOCK_FOLDER = ".memestash.lock";
// A command that holds the lock touches it every few seconds. A lock that no
// command touched for this long belongs to a command that stopped (crashed).
const STALE_LOCK_MS = 30_000;
const HEARTBEAT_MS = 5_000;

// Each Raycast command runs in its own JavaScript context, so this queue alone
// cannot stop Save Meme and the grid from writing at the same time. The lock
// folder can, because mkdir is atomic. A token file in the folder names the
// command that owns it.
const queues = new Map<string, Promise<unknown>>();

const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );

async function withLock<T>(folder: string, work: () => Promise<T>): Promise<T> {
  const lock = join(folder, LOCK_FOLDER);
  const token = join(lock, randomUUID());
  for (;;) {
    try {
      await mkdir(lock);
      await writeFile(token, "");
      break;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      // ENOENT: a stale-lock check removed the folder before the token was written.
      if (code !== "EEXIST" && code !== "ENOENT") throw error;
      await removeIfStale(lock);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
  const heartbeat = setInterval(() => {
    const now = new Date();
    utimes(lock, now, now).catch(() => undefined);
  }, HEARTBEAT_MS);
  try {
    return await work();
  } finally {
    clearInterval(heartbeat);
    // Release the lock only if this command still owns it.
    if (await exists(token)) await rm(lock, { recursive: true, force: true });
  }
}

// Removes the lock only when its owner stopped touching it. The rename is
// atomic, so if another command took the lock in the meantime, the moved
// folder holds a different token and goes back.
async function removeIfStale(lock: string): Promise<void> {
  const info = await stat(lock).catch(() => undefined);
  if (!info || Date.now() - info.mtimeMs <= STALE_LOCK_MS) return;
  const owners = (await readdir(lock).catch(() => [])).join();
  const moved = `${lock}.stale-${randomUUID()}`;
  if (
    !(await rename(lock, moved).then(
      () => true,
      () => false,
    ))
  )
    return;
  if ((await readdir(moved).catch(() => [])).join() === owners) {
    await rm(moved, { recursive: true, force: true });
  } else {
    await rename(moved, lock).catch(() =>
      rm(moved, { recursive: true, force: true }),
    );
  }
}

/**
 * Read, change, and write the manifest under the lock. If `change` throws,
 * nothing is written. A damaged manifest is renamed to
 * `index.damaged-<time>.json` first, so no names or keywords are lost.
 */
export function changeManifest<T>(
  folder: string,
  change: (manifest: Manifest) => T | Promise<T>,
): Promise<T> {
  const run = (queues.get(folder) ?? Promise.resolve()).then(async () => {
    await mkdir(folder, { recursive: true });
    return withLock(folder, async () => {
      const manifestPath = join(folder, MANIFEST_FILENAME);
      let manifest: Manifest;
      let before = "";
      try {
        manifest = loadManifest(manifestPath);
        if (existsSync(manifestPath)) before = JSON.stringify(manifest);
      } catch (error) {
        if (!(error instanceof DamagedManifestError)) throw error;
        await rename(
          manifestPath,
          join(folder, `index.damaged-${Date.now()}.json`),
        );
        manifest = { version: MANIFEST_VERSION, items: {} };
      }
      const result = await change(manifest);
      if (JSON.stringify(manifest) === before) return result;
      // Write a temp file and rename it, so a crash cannot leave half a file.
      const temp = `${manifestPath}.${randomUUID()}.tmp`;
      await writeFile(temp, JSON.stringify(manifest, null, 2) + "\n", "utf8");
      await rename(temp, manifestPath);
      return result;
    });
  });
  queues.set(
    folder,
    run.catch(() => undefined),
  );
  return run;
}

// ---------------------------------------------------------------------------
// Clipboard sources and downloads

/**
 * What Save Meme found on the clipboard. A browser "Copy Image" gives a URL and
 * also a file or bitmap: the URL keeps GIFs animated, and the fallback is used
 * when the download fails. A raw image may carry bytes read earlier.
 */
export type Source =
  | { kind: "url"; url: string; fallback?: Source }
  | { kind: "file"; path: string }
  | { kind: "raw-image"; data?: Buffer }
  | { kind: "none" };

// Order matters: the HTML <img src> is the only clipboard field that still
// points to an animated GIF after a browser "Copy Image". The bitmap on the
// clipboard is a static frame.
export function pickSource(content: {
  text?: string;
  file?: string;
  html?: string;
}): Source {
  const src = content.html?.match(
    /<img\b[^>]*?\bsrc\s*=\s*(["'])(.*?)\1/i,
  )?.[2];
  const path = content.file?.startsWith("file://")
    ? decodeURIComponent(new URL(content.file).pathname)
    : content.file;
  const file: Source | undefined =
    path && isSavable(path) ? { kind: "file", path } : undefined;
  if (src && /^(https?:|data:image\/)/i.test(src)) {
    return {
      kind: "url",
      url: decodeEntities(src),
      fallback: file ?? { kind: "raw-image" },
    };
  }
  if (file) return file;
  const text = content.text?.trim();
  if (text && /^(https?:\/\/\S+|data:image\/\S+)$/i.test(text)) {
    return { kind: "url", url: text };
  }
  return { kind: "raw-image" };
}

// Save Meme stores GIF, PNG, JPEG, WebP, and HEIC. For a copied TIFF or BMP,
// macOS also puts a bitmap on the clipboard, which is saved as a PNG.
const SAVABLE_EXTENSIONS = [".gif", ".png", ".jpg", ".jpeg", ".webp", ".heic"];

export function isSavable(path: string): boolean {
  return SAVABLE_EXTENSIONS.includes(extname(path).toLowerCase());
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

const EXTENSIONS = {
  gif: ".gif",
  png: ".png",
  jpeg: ".jpg",
  webp: ".webp",
  heic: ".heic",
};

export function detectImageType(
  data: Buffer,
): keyof typeof EXTENSIONS | undefined {
  const ascii = data.subarray(0, 12).toString("latin1");
  if (ascii.startsWith("GIF87a") || ascii.startsWith("GIF89a")) return "gif";
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (data.subarray(0, 8).equals(png)) return "png";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "jpeg";
  if (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP") return "webp";
  if (
    ascii.slice(4, 8) === "ftyp" &&
    /^(heic|heix|mif1|avif)/.test(ascii.slice(8, 12))
  ) {
    return "heic";
  }
  return undefined;
}

const DOWNLOAD_TIMEOUT_MS = 30_000;

export async function download(
  url: string,
  timeoutMs = DOWNLOAD_TIMEOUT_MS,
): Promise<{ data: Buffer; name?: string }> {
  if (url.startsWith("data:")) {
    const comma = url.indexOf(",");
    const meta = url.slice(0, comma);
    const body = url.slice(comma + 1);
    return {
      data: meta.endsWith(";base64")
        ? Buffer.from(body, "base64")
        : Buffer.from(decodeURIComponent(body)),
    };
  }
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Macintosh) Raycast MemeStash" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error(`Download failed (${response.status})`);
    const name = decodeURIComponent(
      basename(new URL(response.url || url).pathname),
    );
    return { data: Buffer.from(await response.arrayBuffer()), name };
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error(
        `Download timed out after ${Math.round(timeoutMs / 1000)} s`,
      );
    }
    throw error;
  }
}

// X shows "GIFs" as MP4 videos. They are converted to real GIFs, so the meme
// still loops when pasted.

export function isVideo(data: Buffer): boolean {
  const ascii = data.subarray(4, 12).toString("latin1");
  return ascii.startsWith("ftyp") && !/^ftyp(heic|heix|mif1|avif)/.test(ascii);
}

// An animated WebP has an ANIM chunk. Some apps paste it as one still frame.
export function isAnimatedWebp(data: Buffer): boolean {
  return (
    detectImageType(data) === "webp" &&
    data.subarray(0, 64).includes(Buffer.from("ANIM"))
  );
}

// The optional /photo/2 or /video/1 picks one item of the post's media.
const X_POST =
  /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[^/]+\/status\/(\d+)(?:\/(?:photo|video)\/(\d+))?/i;
const THREADS_POST =
  /^https?:\/\/(?:www\.)?threads\.(?:net|com)\/@[^/]+\/post\//i;

export function isPostUrl(url: string): boolean {
  return X_POST.test(url) || THREADS_POST.test(url);
}

type XApiMedia = {
  media_key?: string;
  type?: string;
  url?: string;
  variants?: { bit_rate?: number; content_type?: string; url?: string }[];
};
export type XApiPost = {
  data?: { attachments?: { media_keys?: string[] } };
  includes?: { media?: XApiMedia[] };
};

/**
 * Returns the media URL from an X API v2 post lookup: the full-size image for
 * a photo, or the best MP4 for a GIF or video. `index` is the 1-based number
 * in a /photo/2 link. Without it, a GIF or video comes before a photo.
 */
export function pickXMedia(post: XApiPost, index?: number): string {
  const byKey = new Map(post.includes?.media?.map((m) => [m.media_key, m]));
  const media = (post.data?.attachments?.media_keys ?? [])
    .map((key) => byKey.get(key))
    .filter((m): m is XApiMedia => Boolean(m));
  const item = index
    ? media[index - 1]
    : (media.find((m) => m.type === "animated_gif") ??
      media.find((m) => m.type === "video") ??
      media[0]);
  if (!item) throw new Error("This X post has no image, GIF, or video");
  if (item.type === "photo" && item.url) return fullXImageUrl(item.url);
  const mp4 = item.variants
    ?.filter((v) => v.content_type === "video/mp4" && v.url)
    .sort((a, b) => (b.bit_rate ?? 0) - (a.bit_rate ?? 0))[0]?.url;
  if (!mp4) throw new Error("This X post has no image, GIF, or video");
  return mp4;
}

/**
 * Finds the media behind an X post link with the official X API v2, using the
 * user's own bearer token. Threads has no public API for this.
 */
export async function findPostMedia(
  url: string,
  token: string | undefined,
  timeoutMs = DOWNLOAD_TIMEOUT_MS,
): Promise<string> {
  const match = url.match(X_POST);
  if (!match) {
    throw new Error(
      "Threads needs a login. Click the GIF to open it, then use Copy Image",
    );
  }
  if (!token?.trim()) {
    throw new Error(
      "Add an X API token in preferences, or copy the image itself",
    );
  }
  const response = await fetch(
    `https://api.x.com/2/tweets/${match[1]}?expansions=attachments.media_keys&media.fields=type,url,variants`,
    {
      headers: { Authorization: `Bearer ${token.trim()}` },
      signal: AbortSignal.timeout(timeoutMs),
    },
  );
  if (response.status === 401) {
    throw new Error("X did not accept the X API token in preferences");
  }
  if (!response.ok) {
    throw new Error(`Could not read the X post (${response.status})`);
  }
  const post = (await response.json()) as XApiPost;
  return pickXMedia(post, match[2] ? Number(match[2]) : undefined);
}

/**
 * X image URLs (pbs.twimg.com/media/...) often ask for a small or medium copy.
 * This asks for the original size.
 */
export function fullXImageUrl(url: string): string {
  const match = url.match(
    /^https?:\/\/pbs\.twimg\.com\/media\/([\w-]+)(?:\.(\w+))?(?:\?(.*))?$/i,
  );
  if (!match) return url;
  const [, id, extension, query] = match;
  const format = extension ?? new URLSearchParams(query).get("format") ?? "jpg";
  return `https://pbs.twimg.com/media/${id}?format=${format}&name=orig`;
}

/**
 * Giphy URLs on Threads and other sites point to small previews (such as
 * 200.gif), and a Giphy page link is an HTML page. Both become the full-size
 * original GIF.
 */
export function fullGiphyUrl(url: string): string {
  const id =
    url.match(
      /^https?:\/\/media\d*\.giphy\.com\/media\/(?:v1\.[^/]+\/)?([A-Za-z0-9]+)\/[^/]+$/i,
    )?.[1] ??
    url.match(
      /^https?:\/\/(?:www\.)?giphy\.com\/(?:gifs|stickers|embed)\/(?:[^/?#]*-)?([A-Za-z0-9]+)\/?(?:[?#].*)?$/i,
    )?.[1];
  return id ? `https://media.giphy.com/media/${id}/giphy.gif` : url;
}

// ---------------------------------------------------------------------------
// Conversion and compression

const TOOL_FOLDERS = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"];

// Raycast does not use your shell PATH, so look in the usual Homebrew folders.
async function findTool(name: string): Promise<string | undefined> {
  for (const folder of TOOL_FOLDERS) {
    const path = join(folder, name);
    if (await stat(path).catch(() => undefined)) return path;
  }
  return undefined;
}

export async function videoToGif(
  video: Buffer,
  extension = ".mp4",
): Promise<Buffer> {
  const ffmpeg = await findTool("ffmpeg");
  if (!ffmpeg) {
    throw new Error(
      "Install ffmpeg to save videos as GIFs: brew install ffmpeg",
    );
  }
  const base = join(tmpdir(), `memestash-${randomUUID()}`);
  try {
    await writeFile(`${base}${extension}`, video);
    // A palette made from the video gives much better colors than the default.
    await promisify(execFile)(ffmpeg, [
      "-y",
      "-i",
      `${base}${extension}`,
      "-vf",
      "fps=15,scale='min(480,iw)':-2:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse",
      "-loop",
      "0",
      `${base}.gif`,
    ]);
    return await readFile(`${base}.gif`);
  } finally {
    await rm(`${base}${extension}`, { force: true });
    await rm(`${base}.gif`, { force: true });
  }
}

/**
 * Videos and animated WebP files become GIFs, so they loop in every app. If
 * ffmpeg cannot read an animated WebP (older versions), it is kept as WebP.
 */
export async function toGifIfNeeded(data: Buffer): Promise<Buffer> {
  if (isVideo(data)) return videoToGif(data);
  if (isAnimatedWebp(data)) return videoToGif(data, ".webp").catch(() => data);
  return data;
}

const GIF_LIMIT = 1_000_000;
const GIF_MAX_WIDTH = 480;
// Dropping frames below 10 fps makes the motion look choppy.
const MIN_FPS = 10;
const COMPRESS_TIMEOUT_MS = 60_000;
// From the lightest change (lossless) to the strongest. The strongest step
// still looks acceptable.
const LOSSY = [20, 40, 60, 80];
const QUALITY_STEPS = [
  [],
  ...LOSSY.map((lossy) => [`--lossy=${lossy}`]),
  ...[192, 128, 96, 64].flatMap((colors) =>
    LOSSY.map((lossy) => [`--lossy=${lossy}`, `--colors=${colors}`]),
  ),
];
const LIGHTER_STEPS = QUALITY_STEPS.slice(0, -1);
const STRONGEST_STEP = QUALITY_STEPS[QUALITY_STEPS.length - 1];

/**
 * Makes a GIF smaller than 1 MB with gifsicle and the lightest settings that
 * are enough. In order of preference: lossless, mild lossy, fewer colors, max
 * width 480 px, then fewer frames (same speed). If no setting is enough, it
 * returns the smallest result. If gifsicle is missing or fails, it returns the
 * original, so the meme is never lost.
 */
export async function compressGif(
  gif: Buffer,
  timeoutMs = COMPRESS_TIMEOUT_MS,
): Promise<Buffer> {
  if (gif.length <= GIF_LIMIT) return gif;
  const gifsicle = await findTool("gifsicle");
  if (!gifsicle) return gif;
  const folder = await mkdtemp(join(tmpdir(), "memestash-"));
  const deadline = Date.now() + timeoutMs;
  const run = async (...args: string[]) =>
    (
      await promisify(execFile)(gifsicle, args, {
        timeout: Math.max(1, deadline - Date.now()),
        maxBuffer: 64 * 1024 * 1024,
      })
    ).stdout;
  let smallest = gif;
  let count = 0;
  const attempt = async (input: string, options: string[]) => {
    const output = join(folder, `try-${count++}.gif`);
    await run("-O3", ...options, input, "-o", output);
    const data = await readFile(output);
    await rm(output);
    if (detectImageType(data) !== "gif") {
      throw new Error("gifsicle wrote a damaged GIF");
    }
    if (data.length < smallest.length) smallest = data;
    return data;
  };
  try {
    const source = join(folder, "source.gif");
    await writeFile(source, gif);
    const info = await run("--info", source);
    const width = Number(info.match(/logical screen (\d+)x/)?.[1] ?? 0);
    const delays = info
      .split("+ image #")
      .slice(1)
      .map((frame) =>
        Math.round(Number(frame.match(/delay ([\d.]+)s/)?.[1] ?? 0) * 100),
      );
    const duration = delays.reduce((sum, delay) => sum + delay, 0);
    const scale =
      width > GIF_MAX_WIDTH ? ["--resize-width", String(GIF_MAX_WIDTH)] : [];
    const keeps = [2, 3, 4].filter(
      (keep) =>
        duration > 0 &&
        duration / Math.ceil(delays.length / keep) <= 100 / MIN_FPS,
    );

    // Each stage returns the input file and the options every step adds.
    const stages: (() => Promise<[string, string[]]>)[] = [
      async () => [source, []],
    ];
    if (scale.length > 0) stages.push(async () => [source, scale]);
    let full: string | undefined;
    for (const keep of keeps) {
      stages.push(async () => {
        if (!full) {
          // One palette for all frames, then each frame as a full image, so
          // frames can be dropped.
          await run("--colors=255", source, "-o", join(folder, "palette.gif"));
          full = join(folder, "full.gif");
          await run("-U", join(folder, "palette.gif"), "-o", full);
        }
        // Each kept frame gets the delays of the frames it replaces, so the
        // speed stays the same.
        const frames = delays.flatMap((_, i) =>
          i % keep
            ? []
            : [
                `-d${delays.slice(i, i + keep).reduce((sum, d) => sum + d, 0)}`,
                `#${i}`,
              ],
        );
        const dropped = join(folder, `keep-${keep}.gif`);
        await run(full, ...frames, "-o", dropped);
        return [dropped, scale];
      });
    }

    for (const stage of stages) {
      const [input, options] = await stage();
      // The strongest step shows quickly whether this stage can get there.
      const strongest = await attempt(input, [...STRONGEST_STEP, ...options]);
      if (strongest.length >= GIF_LIMIT) continue;
      // Try the lighter steps 4 at a time and use the lightest one that fits.
      for (let i = 0; i < LIGHTER_STEPS.length; i += 4) {
        const results = await Promise.all(
          LIGHTER_STEPS.slice(i, i + 4).map((step) =>
            attempt(input, [...step, ...options]),
          ),
        );
        const result = results.find((data) => data.length < GIF_LIMIT);
        if (result) return result;
      }
      return strongest;
    }
    return smallest;
  } catch {
    // A timeout or a gifsicle error. Every result so far looks acceptable.
    return smallest;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// Thumbnails

const THUMBNAIL_SIZE = 512;

/**
 * A small static PNG per meme, kept outside the library folder so it does not
 * sync to iCloud. Raycast decodes every frame of a GIF in the grid, so big GIFs
 * load slowly without it. Keyed by id, which is the hash of the file's bytes.
 */
export function thumbnailPath(thumbnails: string, id: string): string {
  return join(thumbnails, `${id}.png`);
}

// sips writes the first frame of a GIF. If it fails, the grid uses the original.
export async function makeThumbnail(
  source: string,
  target: string,
): Promise<void> {
  try {
    await mkdir(join(target, ".."), { recursive: true });
    await promisify(execFile)("/usr/bin/sips", [
      "-s",
      "format",
      "png",
      "-Z",
      String(THUMBNAIL_SIZE),
      source,
      "--out",
      target,
    ]);
  } catch {
    // The grid shows the original file.
  }
}

/** Makes the given thumbnails, 4 at a time. */
export async function makeThumbnails(
  thumbnails: string,
  memes: { id: string; path: string }[],
): Promise<void> {
  for (let i = 0; i < memes.length; i += 4) {
    await Promise.all(
      memes
        .slice(i, i + 4)
        .map((meme) =>
          makeThumbnail(meme.path, thumbnailPath(thumbnails, meme.id)),
        ),
    );
  }
}

// ---------------------------------------------------------------------------
// Save Meme

/** Pixel size from macOS sips. 0 × 0 if sips cannot read it; the save still works. */
export async function imageSize(
  path: string,
): Promise<{ w: number; h: number }> {
  try {
    const { stdout } = await promisify(execFile)("/usr/bin/sips", [
      "-g",
      "pixelWidth",
      "-g",
      "pixelHeight",
      path,
    ]);
    return {
      w: Number(stdout.match(/pixelWidth:\s*(\d+)/)?.[1] ?? 0),
      h: Number(stdout.match(/pixelHeight:\s*(\d+)/)?.[1] ?? 0),
    };
  } catch {
    return { w: 0, h: 0 };
  }
}

export type SaveResult = { id: string; entry: MemeEntry; duplicate: boolean };

/**
 * Save downloaded or copied bytes to the library. Videos and animated WebP
 * become GIFs, and GIFs over 1 MB are compressed. The entry is keyed by the
 * hash of the stored bytes, and `sourceHash` remembers the original bytes, so
 * saving either one again finds this entry instead of adding a duplicate.
 */
export async function saveMeme(params: {
  folder: string;
  thumbnails: string;
  data: Buffer;
  /** File name of the source, such as "dance.mp4". Gives the name and file stem. */
  fileName?: string;
}): Promise<SaveResult> {
  const { folder, thumbnails, data, fileName } = params;
  const sourceHash = sha256(data);
  const manifestPath = join(folder, MANIFEST_FILENAME);
  const stored = (manifest: Manifest, hashes: string[]) => {
    for (const hash of hashes) {
      const id = findEntry(manifest, hash);
      if (id && existsSync(join(folder, manifest.items[id].file))) {
        return { id, entry: manifest.items[id], duplicate: true };
      }
    }
    return undefined;
  };

  // Check before the slow conversion. A damaged manifest is backed up below.
  try {
    const known = stored(loadManifest(manifestPath), [sourceHash]);
    if (known) return known;
  } catch (error) {
    if (!(error instanceof DamagedManifestError)) throw error;
  }

  // Conversion and compression can take longer than the stale lock time, so
  // they run before the lock.
  let content = await toGifIfNeeded(data);
  const type = detectImageType(content);
  if (!type)
    throw new Error("This is not a GIF, PNG, JPEG, WebP, or HEIC image");
  if (type === "gif") content = await compressGif(content);
  const id = sha256(content);

  const result = await changeManifest(folder, async (manifest) => {
    const known = stored(manifest, [id, sourceHash]);
    if (known) return known;
    // The file may have been deleted in Finder. Write it again and keep the
    // entry's name and keywords.
    const previousId =
      findEntry(manifest, id) ?? findEntry(manifest, sourceHash);
    const previous = previousId ? manifest.items[previousId] : undefined;
    const stem = fileName
      ? basename(fileName, extname(fileName)).replace(/[^\w.-]+/g, "-")
      : "";
    const file = uniqueDestName(
      folder,
      `${stem || "meme"}${EXTENSIONS[type]}`,
      id,
    );
    await writeFile(join(folder, file), content);

    const entry: MemeEntry = {
      ...previous,
      name: previous?.name ?? (nameFromFilename(stem) || "Untitled Meme"),
      keywords: previous?.keywords ?? [],
      file,
      ...(await imageSize(join(folder, file))),
      bytes: content.length,
      updatedAt: new Date().toISOString(),
      // JSON leaves out undefined fields.
      sourceHash: sourceHash !== id ? sourceHash : undefined,
    };
    if (previousId) delete manifest.items[previousId];
    manifest.items[id] = entry;
    return { id, entry, duplicate: false };
  });
  if (!result.duplicate) {
    await makeThumbnail(
      join(folder, result.entry.file),
      thumbnailPath(thumbnails, id),
    );
  }
  return result;
}

// ---------------------------------------------------------------------------
// Import from Meme Library

// Meme Library (github.com/madeyexz/raycast-meme-library) keeps its images in
// one folder with a `.meme-library.json` index:
// { [file]: { title, tags, addedAt, lastUsedAt?, useCount } }, times in ms.
const MEME_LIBRARY_INDEX = ".meme-library.json";

export type ImportResult = {
  added: number;
  updated: number;
  skipped: number;
  failed: number;
};

function msToIso(value: unknown): string | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? new Date(value).toISOString()
    : undefined;
}

/**
 * Copies the images of a Meme Library folder into MemeStash, with their
 * titles (as names), tags (as keywords), and use counts. The Meme Library
 * folder does not change. An image that is already in MemeStash keeps its
 * name and gets the tags it does not have yet, so running it again is safe.
 */
export async function importMemeLibrary(params: {
  from: string;
  folder: string;
  thumbnails: string;
}): Promise<ImportResult> {
  const { from, folder, thumbnails } = params;
  if (resolve(from) === resolve(folder)) {
    throw new Error(
      "This is your MemeStash folder. Choose the Meme Library folder",
    );
  }
  // With no index, the images are named after their files. A damaged index
  // stops the import before it copies anything, so no titles or tags are lost.
  let index: Record<string, unknown> = {};
  const indexPath = join(from, MEME_LIBRARY_INDEX);
  let text: string | undefined;
  try {
    text = await readFile(indexPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new Error(
        `Could not read ${indexPath}: ${(error as Error).message}`,
      );
    }
  }
  if (text !== undefined) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
    if (!isObject(parsed)) {
      throw new Error(
        `${indexPath} is damaged, so titles and tags cannot be imported. Nothing was copied`,
      );
    }
    index = parsed;
  }
  const files = (await readdir(from))
    .filter((file) => !file.startsWith(".") && isSavable(file))
    .sort();
  if (files.length === 0) throw new Error(`No images in ${from}`);

  const added: { id: string; path: string }[] = [];
  const result = await changeManifest(folder, async (manifest) => {
    const counts: ImportResult = {
      added: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
    };
    for (const source of files) {
      const data = await readFile(join(from, source)).catch(() => undefined);
      const type = data && detectImageType(data);
      if (!data || !type) {
        counts.failed++;
        continue;
      }
      const meta = isObject(index[source]) ? index[source] : {};
      const title =
        typeof meta.title === "string" && meta.title.trim()
          ? meta.title.trim()
          : nameFromFilename(source);
      const tags = Array.isArray(meta.tags)
        ? meta.tags
            .filter((tag): tag is string => typeof tag === "string")
            .map((tag) => tag.trim())
            .filter(Boolean)
        : [];

      const id = sha256(data);
      const knownId = findEntry(manifest, id);
      const known = knownId ? manifest.items[knownId] : undefined;
      const keywords = [...new Set([...(known?.keywords ?? []), ...tags])];
      if (knownId && known && existsSync(join(folder, known.file))) {
        if (keywords.length > known.keywords.length) {
          manifest.items[knownId] = { ...known, keywords };
          counts.updated++;
        } else {
          counts.skipped++;
        }
        continue;
      }

      // Meme Library names files by hash, so the new file is named after the title.
      const stem =
        title
          .replace(/[^\p{L}\p{N}._-]+/gu, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 80) || basename(source, extname(source));
      const file = uniqueDestName(folder, `${stem}${EXTENSIONS[type]}`, id);
      await writeFile(join(folder, file), data);
      const useCount = Number(meta.useCount);
      if (knownId) delete manifest.items[knownId];
      manifest.items[id] = {
        ...known,
        name: known?.name ?? title,
        keywords,
        file,
        ...(await imageSize(join(folder, file))),
        bytes: data.length,
        updatedAt: msToIso(meta.addedAt) ?? new Date().toISOString(),
        lastUsedAt: msToIso(meta.lastUsedAt) ?? known?.lastUsedAt,
        useCount:
          Number.isInteger(useCount) && useCount > 0
            ? useCount
            : known?.useCount,
      };
      added.push({ id, path: join(folder, file) });
      counts.added++;
    }
    return counts;
  });
  await makeThumbnails(thumbnails, added);
  return result;
}
