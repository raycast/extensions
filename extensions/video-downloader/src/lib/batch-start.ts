import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { startCommandQueue, type StartCommandOptions } from "@chrismessina/raycast-downloader";
import { sanitizeFilename } from "@chrismessina/raycast-downloader/paths";
import { logger } from "@chrismessina/raycast-logger";
import {
  describeYtdlpError,
  getCommonArgs,
  getffmpegPath,
  getytdlPath,
  getYtdlpEnv,
  isMac,
  sanitizeVideoTitle,
  singleVideoArgs,
} from "../utils.js";
import { POST_CHANGED, readLink, UNTITLED, type Entry } from "./batch-entries.js";
import { qualityArgs, type Quality } from "./batch-quality.js";
import { buildDownloadArgv, downloadId, downloadMeta, type Download, type DownloadMeta } from "./download-status.js";
import { errorForLog, redactUrlSecrets } from "./log-text.js";
import { PATHS_HERE, toIdFileName, toOutputTemplateText } from "./output-name.js";

// The most videos one batch downloads.
export const BATCH_LIMIT = 100;
export const CONCURRENCY = 3;

export type BatchContext = { batchId: string; downloadFolder: string; ytdlPath: string; ffmpegPath: string };
export type BatchPick = { entry: Entry; playlist?: { title: string; url: string } };
type QueueItem = StartCommandOptions & { id: string; cwd: string };

const log = logger.child("[batch]");

const FOLDER_CHANGED = "Its folder has changed. Open the playlist and download it again.";
const ROOT_GONE = "Its download folder can't be found. Download it again.";

// Names the folder of the playlist whose link is in it.
export const PLAYLIST_MARKER = ".playlist-url";

// Playlist, Playlist-1, …: the folders of playlists with no name, or named so.
const SHARED_NAME = /^playlist(-\d+)?$/i;

// Where each playlist goes in one pass of starting downloads, by lowercased
// folder: the folders of a case-insensitive disk, picked before they exist.
type Claimed = Map<string, { url: string; name: string }>;

// A playlist's folder is named after it. One with no name, or a name of the
// Playlist, Playlist-1, … kind, goes in the first of: the folder this pass
// picked for it, a folder marked as its own, the folder it had before if that
// is gone (`stored`), the first new one. Deciding and making the folder happen
// with no wait in between, so nothing else can take it.
export function playlistFolder(
  downloadFolder: string,
  playlistTitle: string,
  place?: { url: string; stored?: string; claimed?: Claimed },
): string {
  // sanitizeFilename answers "download" when nothing usable is left, which is
  // also a title a playlist can have. The added letter tells the two apart.
  const isEmpty = sanitizeFilename(`${playlistTitle}x`) === "x";
  const name = isEmpty ? "Playlist" : sanitizeFilename(playlistTitle);
  if (!place?.url || !SHARED_NAME.test(name)) return path.join(downloadFolder, name);
  return sharedPlaylistFolder(downloadFolder, place.url, place.stored, place.claimed ?? new Map());
}

function sharedPlaylistFolder(
  downloadFolder: string,
  url: string,
  stored: string | undefined,
  claimed: Claimed,
): string {
  let names: string[] = [];
  try {
    names = fs.readdirSync(downloadFolder).filter((name) => SHARED_NAME.test(name));
  } catch {
    // No download folder yet.
  }
  const taken = new Set(names.map((name) => name.toLowerCase()));
  const isFree = (name: string) => !taken.has(name.toLowerCase()) && !claimed.has(name.toLowerCase());
  const pick = (name: string) => {
    claimed.set(name.toLowerCase(), { url, name });
    return path.join(downloadFolder, name);
  };
  const picked = [...claimed.values()].find((holder) => holder.url === url)?.name;
  if (picked) return pick(picked);
  const marked = names.find((name) => markedUrl(path.join(downloadFolder, name)) === url);
  if (marked) return pick(marked);
  if (stored && SHARED_NAME.test(stored) && isFree(stored)) return pick(stored);
  for (let count = 0; ; count++) {
    const name = count ? `Playlist-${count}` : "Playlist";
    if (isFree(name)) return pick(name);
  }
}

function markedUrl(folder: string): string | undefined {
  try {
    return fs.readFileSync(path.join(folder, PLAYLIST_MARKER), "utf8").trim();
  } catch {
    return undefined;
  }
}

function folderOf(downloadFolder: string, playlist: BatchPick["playlist"], claimed: Claimed, stored?: string): string {
  if (!playlist) return path.resolve(downloadFolder);
  return playlistFolder(downloadFolder, playlist.title, { url: playlist.url, stored, claimed });
}

// Only these count as the video. Subtitles, thumbnails, descriptions and
// unfinished downloads beside it can carry its name too. The list is yt-dlp's:
// the video and audio in MEDIA_EXTENSIONS, and the common rest of
// _UnsafeExtensionError.ALLOWED_EXTENSIONS, in yt_dlp/utils/_utils.py.
const MEDIA_EXTENSIONS = new Set(
  [
    "avi flv mkv mov mp4 webm 3g2 3gp f4v mk3d divx mpg ogv m4v wmv",
    "aiff alac flac m4a mka mp3 ogg opus wav aac ape asf f4a f4b m4b m4r oga ogx spx vorbis wma weba",
    "asx ismv m2t m2ts m2v m4s mp2v mp4v mpe mpeg mpeg1 mpeg2 mpeg4 mxf ogm qt rm ts vob",
    "3ga ac3 adts aif au dts isma mp1 mp2 mp4a mpa mpga ra",
  ].flatMap((line) => line.split(" ")),
);

// Which of these videos have a file named "… (<id>).<ext>" in the folder.
export function downloadedIds(folder: string, ids: string[]): Set<string> {
  let files: fs.Dirent[];
  try {
    files = fs.readdirSync(folder, { withFileTypes: true });
  } catch {
    return new Set();
  }
  const endings = new Set<string>();
  for (const file of files) {
    const { name: stem, ext } = path.parse(file.name);
    if (!file.isFile() || !MEDIA_EXTENSIONS.has(ext.slice(1).toLowerCase()) || !stem.endsWith(")")) continue;
    // An id can hold parentheses too, so every "(" may be where it starts.
    for (let at = stem.indexOf("("); at !== -1; at = stem.indexOf("(", at + 1)) endings.add(stem.slice(at));
  }
  return new Set(ids.filter((id) => endings.has(`(${toIdFileName(id)})`)));
}

export function isAlreadyDownloaded(folder: string, entryId: string): boolean {
  return downloadedIds(folder, [entryId]).has(entryId);
}

// `folder` is already decided: see playlistFolder.
function queueItem(
  { entry, playlist }: BatchPick,
  quality: Quality,
  ctx: BatchContext,
  folder: string,
  index?: number,
): QueueItem {
  const untitled = entry.title === UNTITLED;
  // The template keeps an untitled video's id the same once its name arrives.
  const title = untitled ? (entry.name ?? entry.id) : entry.title;
  const template = `${untitled ? UNTITLED : toOutputTemplateText(entry.title)} (%(id)s).%(ext)s`;
  const { PYTHONUNBUFFERED, PATH } = getYtdlpEnv(ctx.ytdlPath);
  const options = [
    ...getCommonArgs(),
    ...PATHS_HERE,
    "-o",
    template,
    ...singleVideoArgs(entry.playlistItem),
    // Some sites list an album like a single video, and --no-playlist would
    // still download all of it. This makes yt-dlp exit 101 instead.
    ...(entry.playlistItem ? [] : ["--break-match-filters", "playlist_count<=?1"]),
    ...qualityArgs(quality, ctx.ffmpegPath),
  ];
  const meta: DownloadMeta = {
    url: entry.pageUrl ?? entry.url,
    title,
    medium: quality === "mp3" || entry.audio ? "Audio" : "Video",
    ...(entry.thumbnail && { thumbnail: entry.thumbnail }),
    playlist: playlist && { title: playlist.title, url: playlist.url },
    batch: {
      id: ctx.batchId,
      quality,
      index,
      playlistItem: entry.playlistItem,
      untitled: untitled || undefined,
      embedded: entry.referer ? true : undefined,
      videoId: entry.playlistItem || untitled ? entry.id : undefined,
      folder: path.relative(ctx.downloadFolder, folder),
      root: path.resolve(ctx.downloadFolder),
    },
  };
  return {
    id: downloadId(path.join(folder, template), entry.id),
    argv: buildDownloadArgv(
      ctx.ytdlPath,
      options,
      entry.referer ? ["--referer", entry.referer, entry.url] : [entry.url],
    ),
    cwd: folder,
    filename: title,
    env: { PYTHONUNBUFFERED, PATH },
    progress: { kind: "ytdlp" },
    meta,
  };
}

export function buildQueueItems(picks: BatchPick[], quality: Quality, ctx: BatchContext): QueueItem[] {
  const claimed: Claimed = new Map();
  // An id stands for one output file, and the package refuses a whole queue that repeats one.
  const items = new Map<string, QueueItem>();
  for (const { entry, playlist } of picks) {
    // Cleaned as in Download Video, so both give one video the same id and file name.
    const title = entry.title === UNTITLED ? UNTITLED : sanitizeVideoTitle(entry.title);
    const folder = folderOf(ctx.downloadFolder, playlist, claimed);
    const item = queueItem({ entry: { ...entry, title }, playlist }, quality, ctx, folder, items.size);
    if (!items.has(item.id)) items.set(item.id, item);
  }
  return [...items.values()];
}

async function startQueue(items: QueueItem[]): Promise<{ started: string[]; conflicts: string[] }> {
  if (items.length === 0) return { started: [], conflicts: [] };
  for (const { cwd, meta } of items) {
    fs.mkdirSync(cwd, { recursive: true });
    const playlist = (meta as DownloadMeta | undefined)?.playlist;
    const marker = path.join(cwd, PLAYLIST_MARKER);
    if (playlist?.url && SHARED_NAME.test(path.basename(cwd)) && !fs.existsSync(marker)) {
      fs.writeFileSync(marker, playlist.url);
    }
  }
  // Only ids and masked links: a folder or file name can be built from a link
  // whose parameters are secret, after the "?" that masking looks for is gone.
  log.log("Starting downloads", {
    items: items.map(({ id, argv }) => ({ id, url: redactUrlSecrets(argv.at(-1) ?? "") })),
  });
  try {
    const result = await startCommandQueue({
      items,
      concurrency: CONCURRENCY,
      notifyOnFinish: { title: "Video Downloader", enabled: isMac },
    });
    log.log("Downloads started", result);
    return result;
  } catch (error) {
    log.warn("Couldn't start the downloads", { error: errorForLog(error) });
    throw error;
  }
}

export async function startBatch(
  picks: BatchPick[],
  quality: Quality,
  ctx: Omit<BatchContext, "batchId">,
): Promise<{ batchId: string; started: string[]; conflicts: string[]; total: number }> {
  const batchId = randomUUID();
  const items = buildQueueItems(picks, quality, { ...ctx, batchId }).slice(0, BATCH_LIMIT);
  return { batchId, ...(await startQueue(items)), total: picks.length };
}

async function storedEntry(
  { url, title, thumbnail, medium, batch }: DownloadMeta & { batch: NonNullable<DownloadMeta["batch"]> },
  ytdlPath: string,
): Promise<Entry> {
  // An untitled row's title is the name shown, or the id.
  const stored = {
    ...(batch.untitled ? { title: UNTITLED, name: title } : { title }),
    ...(thumbnail && { thumbnail }),
    ...(medium === "Audio" && { audio: true as const }),
  };
  if (batch.embedded) {
    // Whatever the page plays now: the id can come from the stream's address, which expires.
    const { entries } = await readLink(url, ytdlPath);
    if (entries.length !== 1) throw new Error("Couldn't find this video on its page again.");
    return { ...entries[0], ...stored };
  }
  if (batch.playlistItem) {
    // Found by its id: the post may hold other videos by now.
    const { entries } = await readLink(url, ytdlPath);
    const entry = entries.find(({ id }) => id === batch.videoId);
    if (!entry) throw new Error(POST_CHANGED);
    return { ...entry, ...stored };
  }
  // Only an untitled video's name needs its id. Rows stored before videoId have the id as the title.
  return { key: url, id: batch.videoId ?? title, url, ...stored };
}

// Starts batch downloads again from what their rows stored, under the same ids.
export async function retryDownloads(
  statuses: Download[],
): Promise<{ started: string[]; conflicts: string[]; failed: { id: string; message: string }[] }> {
  const ytdlPath = getytdlPath();
  const ffmpegPath = getffmpegPath();
  const failed: { id: string; message: string }[] = [];
  type Rebuilt = { id: string; entry: Entry; meta: DownloadMeta; batch: NonNullable<DownloadMeta["batch"]> };

  const rebuild = async (status: Download): Promise<Rebuilt | undefined> => {
    const meta = downloadMeta(status);
    const { batch } = meta;
    if (!batch) return undefined;
    try {
      return { id: status.id, entry: await storedEntry({ ...meta, batch }, ytdlPath), meta, batch };
    } catch (error) {
      log.warn("Couldn't retry a download", { id: status.id, error: errorForLog(error) });
      failed.push({ id: status.id, message: describeYtdlpError(error).message });
      return undefined;
    }
  };

  // A few at a time, as reading a post or page again runs yt-dlp.
  const rebuilt: Rebuilt[] = [];
  for (let at = 0; at < statuses.length; at += CONCURRENCY) {
    const chunk = await Promise.all(statuses.slice(at, at + CONCURRENCY).map(rebuild));
    rebuilt.push(...chunk.filter((row) => row !== undefined));
  }
  // Every page is read: from here to making the folders nothing waits.
  const claimed: Claimed = new Map();
  const items: QueueItem[] = [];
  for (const {
    id,
    entry,
    meta: { playlist },
    batch,
  } of rebuilt) {
    // The download folder it was saved under, even if Download Path changed since.
    const base = batch.root;
    if (!base || !fs.existsSync(base)) {
      failed.push({ id, message: ROOT_GONE });
      continue;
    }
    const ctx = { batchId: batch.id, downloadFolder: base, ytdlPath, ffmpegPath };
    // Picked on a copy, so a download refused below takes no folder from the others.
    const trial: Claimed = new Map(claimed);
    const folder = folderOf(base, playlist, trial, batch.folder);
    // The id stands for the file, so a download never moves to another folder:
    // there it could run beside a fresh start of the same video.
    if (batch.folder !== undefined && path.resolve(base, batch.folder) !== path.resolve(folder)) {
      failed.push({ id, message: FOLDER_CHANGED });
      continue;
    }
    for (const [name, holder] of trial) claimed.set(name, holder);
    items.push({ ...queueItem({ entry, playlist }, batch.quality, ctx, folder, batch.index), id });
  }
  return { ...(await startQueue(items)), failed };
}
