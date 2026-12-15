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

/** What plutil reports when the key it was asked to extract does not exist. */
const MISSING_KEY_MARKER = "No value at that key path";

const UNREADABLE_PREFERENCES_MESSAGE = "Could not read the CleanShot X preferences";
const UNSUPPORTED_HISTORY_MESSAGE = "The CleanShot X history is in a format this extension does not support";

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
 *
 * A history that does not exist yet is an empty list. Preferences that cannot be read, or a history
 * in a format this extension does not understand, throw instead of looking like an empty history.
 */
export async function getCaptures(): Promise<Capture[]> {
  const blob = await readHistoryBlob();
  if (!blob) return [];

  let entries: unknown;
  try {
    entries = JSON.parse(Buffer.from(blob, "base64").toString("utf8"));
  } catch {
    throw new Error(UNSUPPORTED_HISTORY_MESSAGE);
  }
  if (!Array.isArray(entries)) throw new Error(UNSUPPORTED_HISTORY_MESSAGE);
  // Entries without a file are skipped, but a history where nothing looks like an entry at all
  // means CleanShot changed its format.
  if (entries.length > 0 && !entries.some(isHistoryEntry)) throw new Error(UNSUPPORTED_HISTORY_MESSAGE);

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

  // Only folders that were found and still exist are reused. A miss is looked up again next time,
  // because Spotlight may not have indexed a new capture yet, or it may be saved later.
  const cacheKey = String(captures[0].createdAt.getTime());
  const cached = saveDirectoryCache.get(cacheKey);
  if (cached && existsSync(cached)) return cached;

  const filenames = captures
    .slice(0, SAVE_DIRECTORY_SAMPLE_SIZE)
    .map((capture) => capture.filename)
    .filter((filename) => !/["\\]/.test(filename));
  if (filenames.length === 0) return undefined;

  const query = filenames.map((filename) => `kMDItemFSName == "${filename}"`).join(" || ");

  // The home folder is searched first because that is where captures usually are. Only when nothing
  // is there does the search widen to everything Spotlight indexes, such as an external drive.
  const directory =
    mostCommon(await findSavedCaptureDirectories(["-onlyin", homedir(), query])) ??
    mostCommon(await findSavedCaptureDirectories([query]));

  if (directory) saveDirectoryCache.set(cacheKey, directory);
  return directory;
}

async function findSavedCaptureDirectories(mdfindArguments: string[]): Promise<string[]> {
  const { stdout } = await execFileAsync("mdfind", mdfindArguments);

  return stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.includes(MEDIA_CACHE_MARKER))
    .map((line) => dirname(line));
}

function readHistoryBlob(): Promise<string> {
  return new Promise((resolve, reject) => {
    const exporter = spawn("defaults", ["export", DOMAIN, "-"]);
    const extractor = spawn("plutil", ["-extract", HISTORY_KEY, "raw", "-o", "-", "-"]);

    let blob = "";
    let extractorErrors = "";
    let exporterCode: number | null | undefined;
    let extractorCode: number | null | undefined;
    let settled = false;

    const fail = () => {
      if (settled) return;
      settled = true;
      reject(new Error(UNREADABLE_PREFERENCES_MESSAGE));
    };

    const finish = () => {
      if (settled || exporterCode === undefined || extractorCode === undefined) return;
      if (exporterCode !== 0) return fail();
      // An absent history key just means CleanShot has not recorded a capture yet. Any other
      // reason for plutil to fail is a real error.
      if (extractorCode !== 0 && !extractorErrors.includes(MISSING_KEY_MARKER)) return fail();
      settled = true;
      resolve(extractorCode === 0 ? blob : "");
    };

    exporter.stdout.pipe(extractor.stdin);
    exporter.on("error", fail);
    extractor.on("error", fail);

    // Both pipes emit EPIPE if the other process exits early; the exit codes below are what decide.
    exporter.stdout.on("error", () => undefined);
    extractor.stdin.on("error", () => undefined);

    extractor.stdout.on("data", (chunk: Buffer) => (blob += chunk.toString()));
    extractor.stderr.on("data", (chunk: Buffer) => (extractorErrors += chunk.toString()));
    exporter.on("close", (code) => {
      exporterCode = code;
      finish();
    });
    extractor.on("close", (code) => {
      extractorCode = code;
      finish();
    });
  });
}

function isHistoryEntry(entry: unknown): boolean {
  return typeof entry === "object" && entry !== null && typeof (entry as HistoryEntry).creationDate === "number";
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
