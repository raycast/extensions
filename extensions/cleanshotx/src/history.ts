import { Cache } from "@raycast/api";
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);

const DOMAIN = "pl.maketheweb.cleanshotx";
const HISTORY_KEY = "mediaHistory";

/** CleanShot keeps a private copy of every capture here to power its own history popup. */
const MEDIA_CACHE_MARKER = "/Library/Application Support/CleanShot/media/";

/** CleanShot stores timestamps as seconds since the Cocoa reference date (2001-01-01 UTC). */
const COCOA_EPOCH_OFFSET = 978_307_200;

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".heic", ".gif", ".tiff", ".webp"]);

/** How many recent captures are used to locate the folder CleanShot saves to. */
const SAVE_DIRECTORY_SAMPLE_SIZE = 15;

export interface Capture {
  path: string;
  filename: string;
  createdAt: Date;
  app?: string;
  windowTitle?: string;
  bundleId?: string;
  isImage: boolean;
}

interface HistoryEntry {
  url?: string | null;
  creationDate?: number;
  appMetadata?: { app?: string; window?: string; bundleID?: string } | null;
}

/**
 * Reads CleanShot's capture history.
 *
 * The history is a JSON array stored as a binary blob inside CleanShot's preferences. It is read
 * through `defaults`, which asks the preferences daemon rather than the file on disk, so a capture
 * taken moments ago is already visible. Extracting the blob inside the pipe keeps the rest of the
 * preference domain, which holds CleanShot account details, out of this process.
 */
export async function getCaptures(): Promise<Capture[]> {
  const blob = await readHistoryBlob();
  if (!blob) return [];

  let entries: unknown;
  try {
    entries = JSON.parse(Buffer.from(blob, "base64").toString("utf8"));
  } catch {
    return [];
  }
  if (!Array.isArray(entries)) return [];

  return entries
    .flatMap((entry) => toCapture(entry as HistoryEntry))
    .filter((capture) => existsSync(capture.path))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

const saveDirectoryCache = new Cache({ namespace: "cleanshotx-save-directory" });

/**
 * Locates the folder CleanShot saves captures to.
 *
 * CleanShot does not store that folder in its preferences, so it is inferred from where recent
 * captures actually landed. Captures that were only copied to the clipboard never leave CleanShot's
 * private cache, which is why several recent ones are looked up and the most common folder wins.
 * Returns undefined when no saved capture can be found, rather than guessing a folder.
 */
export async function getSaveDirectory(captures: Capture[]): Promise<string | undefined> {
  if (captures.length === 0) return undefined;

  const cacheKey = String(captures[0].createdAt.getTime());
  const cached = saveDirectoryCache.get(cacheKey);
  if (cached !== undefined) return cached || undefined;

  const filenames = captures
    .slice(0, SAVE_DIRECTORY_SAMPLE_SIZE)
    .map((capture) => capture.filename)
    .filter((filename) => !/["\\]/.test(filename));
  if (filenames.length === 0) return undefined;

  const query = filenames.map((filename) => `kMDItemFSName == "${filename}"`).join(" || ");
  const matches = await execFileAsync("mdfind", ["-onlyin", homedir(), query])
    .then(({ stdout }) => stdout)
    .catch(() => "");

  const directories = matches
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.includes(MEDIA_CACHE_MARKER))
    .map((line) => dirname(line));

  const directory = mostCommon(directories);
  saveDirectoryCache.set(cacheKey, directory ?? "");
  return directory;
}

function readHistoryBlob(): Promise<string> {
  return new Promise((resolve) => {
    const exporter = spawn("defaults", ["export", DOMAIN, "-"]);
    const extractor = spawn("plutil", ["-extract", HISTORY_KEY, "raw", "-o", "-", "-"]);

    let blob = "";
    let settled = false;
    const settle = (value: string) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    exporter.stdout.pipe(extractor.stdin);
    exporter.on("error", () => settle(""));
    extractor.on("error", () => settle(""));

    // Both pipes emit EPIPE if the other process exits early; the exit code below is what decides.
    exporter.stdout.on("error", () => undefined);
    extractor.stdin.on("error", () => undefined);

    extractor.stdout.on("data", (chunk: Buffer) => (blob += chunk.toString()));
    // plutil exits non-zero when the key is absent, which is simply an empty history.
    extractor.on("close", (code) => settle(code === 0 ? blob : ""));
  });
}

function toCapture(entry: HistoryEntry): Capture[] {
  if (!entry?.url || typeof entry.creationDate !== "number") return [];

  const path = toPath(entry.url);
  if (!path) return [];

  return [
    {
      path,
      filename: basename(path),
      createdAt: new Date((entry.creationDate + COCOA_EPOCH_OFFSET) * 1000),
      app: entry.appMetadata?.app || undefined,
      windowTitle: entry.appMetadata?.window || undefined,
      bundleId: entry.appMetadata?.bundleID || undefined,
      isImage: IMAGE_EXTENSIONS.has(extname(path).toLowerCase()),
    },
  ];
}

function toPath(url: string): string | undefined {
  try {
    return fileURLToPath(url);
  } catch {
    return undefined;
  }
}

function mostCommon(values: string[]): string | undefined {
  const counts = new Map<string, number>();
  let best: string | undefined;
  let bestCount = 0;

  for (const value of values) {
    const count = (counts.get(value) ?? 0) + 1;
    counts.set(value, count);
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }

  return best;
}
