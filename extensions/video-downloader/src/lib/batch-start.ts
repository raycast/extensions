import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { startCommandQueue, type StartCommandOptions } from "@chrismessina/raycast-downloader";
import { sanitizeFilename } from "@chrismessina/raycast-downloader/paths";
import { logger } from "@chrismessina/raycast-logger";
import {
  describeYtdlpError,
  downloadPath,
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

export function playlistFolder(downloadFolder: string, playlistTitle: string): string {
  // sanitizeFilename answers "download" when nothing usable is left, which is
  // also a title a playlist can have. The added letter tells the two apart.
  const isEmpty = sanitizeFilename(`${playlistTitle}x`) === "x";
  return path.join(downloadFolder, isEmpty ? "Playlist" : sanitizeFilename(playlistTitle));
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

function queueItem({ entry, playlist }: BatchPick, quality: Quality, ctx: BatchContext, index?: number): QueueItem {
  const folder = playlist ? playlistFolder(ctx.downloadFolder, playlist.title) : ctx.downloadFolder;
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
    medium: quality === "mp3" ? "Audio" : "Video",
    playlist: playlist && { title: playlist.title, url: playlist.url },
    batch: {
      id: ctx.batchId,
      quality,
      index,
      playlistItem: entry.playlistItem,
      untitled: untitled || undefined,
      embedded: entry.referer ? true : undefined,
      videoId: entry.playlistItem || untitled ? entry.id : undefined,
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
  // An id stands for one output file, and the package refuses a whole queue that repeats one.
  const items = new Map<string, QueueItem>();
  for (const { entry, playlist } of picks) {
    // Cleaned as in Download Video, so both give one video the same id and file name.
    const title = entry.title === UNTITLED ? UNTITLED : sanitizeVideoTitle(entry.title);
    const item = queueItem({ entry: { ...entry, title }, playlist }, quality, ctx, items.size);
    if (!items.has(item.id)) items.set(item.id, item);
  }
  return [...items.values()];
}

async function startQueue(items: QueueItem[]): Promise<{ started: string[]; conflicts: string[] }> {
  if (items.length === 0) return { started: [], conflicts: [] };
  for (const folder of new Set(items.map(({ cwd }) => cwd))) fs.mkdirSync(folder, { recursive: true });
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
  { url, title, batch }: DownloadMeta & { batch: NonNullable<DownloadMeta["batch"]> },
  ytdlPath: string,
): Promise<Entry> {
  // An untitled row's title is the name shown, or the id.
  const stored = batch.untitled ? { title: UNTITLED, name: title } : { title };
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
  const items: QueueItem[] = [];
  const failed: { id: string; message: string }[] = [];

  const rebuild = async (status: Download): Promise<QueueItem | undefined> => {
    const { batch, playlist, ...rest } = downloadMeta(status);
    if (!batch) return undefined;
    try {
      const entry = await storedEntry({ ...rest, batch }, ytdlPath);
      const ctx = { batchId: batch.id, downloadFolder: downloadPath, ytdlPath, ffmpegPath };
      return { ...queueItem({ entry, playlist }, batch.quality, ctx, batch.index), id: status.id };
    } catch (error) {
      log.warn("Couldn't retry a download", { id: status.id, error: errorForLog(error) });
      failed.push({ id: status.id, message: describeYtdlpError(error).message });
      return undefined;
    }
  };

  // A few at a time, as reading a post or page again runs yt-dlp.
  for (let at = 0; at < statuses.length; at += CONCURRENCY) {
    const rebuilt = await Promise.all(statuses.slice(at, at + CONCURRENCY).map(rebuild));
    items.push(...rebuilt.filter((item) => item !== undefined));
  }
  return { ...(await startQueue(items)), failed };
}
