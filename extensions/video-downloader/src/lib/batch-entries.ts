import { logger } from "@chrismessina/raycast-logger";
import { execa } from "execa";
import {
  getCommonArgs,
  getYtdlpEnv,
  isLiveStream,
  isPlaylistPage,
  normalizeVideoUrl,
  ytdlpDumpJson,
  ytdlpFetchPage,
} from "../utils.js";
import { isNoVideoOnPage, type LoadedVideo, loadVideoInfo } from "./embedded-video.js";
import { errorForLog, redactUrlSecrets } from "./log-text.js";

const log = logger.child("[batch]");

// yt-dlp's own output template, for an entry it gave no title.
export const UNTITLED = "%(title)s";

export const POST_CHANGED = "The post has changed, so this video can't be found in it.";

// The most videos read from one link.
export const PLAYLIST_LIMIT = 500;

export type Entry = {
  key: string; // the dedupe key: `${extractor}:${id}`, or the link for the generic extractor
  id: string;
  url: string; // what yt-dlp downloads; the post's URL for a carousel item
  title: string; // UNTITLED when yt-dlp gave none
  duration?: number; // seconds
  name?: string; // read after the list opens, for an entry listed without a title; shown, never the file name
  uploader?: string; // read with name
  audio?: true; // read with name: the track has no video
  thumbnail?: string; // read with name: artwork for Download History
  playlistItem?: number; // 1-based, carousel items only
  unavailable?: "Private" | "Deleted" | "Unavailable" | "Live";
  referer?: string; // the page that plays an embedded stream
  pageUrl?: string; // the link the user gave for an embedded stream
};

export type ReadResult = {
  source: string; // the link as extracted
  playlist?: { title: string; url: string; total?: number }; // total is yt-dlp's playlist_count
  entries: Entry[];
  preselect: "all" | { keys: string[] }; // a watch?v=…&list=… link preselects only its video
};

// The fields read from yt-dlp's -J output, for a playlist, an entry or a video.
type FlatInfo = {
  _type?: string;
  id?: string | null;
  title?: string | null;
  duration?: number | null;
  url?: string | null;
  webpage_url?: string | null;
  ie_key?: string | null;
  extractor_key?: string | null;
  live_status?: string | null;
  playlist_index?: number | null;
  playlist_count?: number | null;
  entries?: (FlatInfo | null)[];
};

function unavailableReason(info: FlatInfo): Entry["unavailable"] {
  if (info.title === "[Private video]") return "Private";
  if (info.title === "[Deleted video]") return "Deleted";
  if (isLiveStream(info)) return "Live";
  // yt-dlp lists YouTube's private videos with every detail empty. Only entries
  // in a list have an ie_key.
  if (info.ie_key === "Youtube" && !info.title && info.duration == null) return "Unavailable";
  return undefined;
}

// A generic id is only a file name, so the link identifies the video, with the
// item number when one page has several.
function entryKey(info: FlatInfo, id: string, url: string, playlistItem?: number): string {
  const extractor = (info.ie_key ?? info.extractor_key ?? "generic").toLowerCase();
  if (extractor !== "generic") return `${extractor}:${id}`;
  return playlistItem ? `generic:${url}#${playlistItem}` : `generic:${url}`;
}

function toEntry(info: FlatInfo, url: string, playlistItem?: number): Entry {
  const id = info.id ?? url;
  return {
    key: entryKey(info, id, url, playlistItem),
    id,
    url,
    title: info.title || UNTITLED,
    duration: info.duration ?? undefined,
    playlistItem,
    unavailable: unavailableReason(info),
  };
}

const youtubeLink = (id: string) => `https://www.youtube.com/watch?v=${id}`;

// yt-dlp can give a YouTube entry's id as its url, and would read one that
// starts with "-" as an option.
function entryLink({ ie_key, url }: FlatInfo): string | undefined {
  return url && ie_key === "Youtube" && !URL.canParse(url) ? youtubeLink(url) : (url ?? undefined);
}

function toEntries(infos: (FlatInfo | null)[], postUrl: string): Entry[] {
  return infos.flatMap((info, index) => {
    if (!info) return [];
    // A channel's entries are its tabs, each a playlist of its own.
    if (info.entries) return toEntries(info.entries, info.webpage_url ?? postUrl);
    if (!info.id && !info.url) return [];
    const link = info._type?.startsWith("url") ? entryLink(info) : undefined;
    // A whole playlist or channel would download as one queue item, past the batch limit.
    if (info.ie_key === "YoutubeTab" || (link && isPlaylistPage(link))) return [];
    if (link) return toEntry(info, link);
    // A carousel item has no link of its own. Any `url` on it is a media file's, which expires.
    return toEntry(info, postUrl, info.playlist_index ?? index + 1);
  });
}

function videoInPlaylistLink(source: string): string | undefined {
  // The form accepts a link with no "https://".
  const full = /^https?:\/\//i.test(source) ? source : `https://${source}`;
  if (!URL.canParse(full)) return undefined;
  const { hostname, pathname, searchParams } = new URL(full);
  if (!searchParams.has("list")) return undefined;
  return searchParams.get("v") || (hostname === "youtu.be" && pathname.split("/")[1]) || undefined;
}

export function parseFlat(json: unknown, source: string): ReadResult {
  const info = json as FlatInfo | null;
  if (!info) throw new Error("yt-dlp found no video at this link.");
  const url = normalizeVideoUrl(source);
  if (!info.entries) return { source, entries: [toEntry(info, url)], preselect: "all" };

  const hasTabs = info.entries.some((entry) => entry?.entries);
  // yt-dlp applies --playlist-end to each tab, so cut the whole list too.
  const entries = toEntries(info.entries, url).slice(0, PLAYLIST_LIMIT);
  const videoId = info.extractor_key?.startsWith("Youtube") ? videoInPlaylistLink(source) : undefined;
  const key = `youtube:${videoId}`;
  // The linked video can come after the part of the playlist that was read.
  if (videoId && !entries.some((entry) => entry.key === key)) {
    entries.unshift({ key, id: videoId, url: youtubeLink(videoId), title: UNTITLED });
    entries.splice(PLAYLIST_LIMIT);
  }
  return {
    source,
    playlist: {
      title: info.title || "Playlist",
      url: info.webpage_url ?? url,
      // With tabs, playlist_count is the number of tabs.
      total: hasTabs ? undefined : (info.playlist_count ?? undefined),
    },
    entries,
    preselect: videoId ? { keys: [key] } : "all",
  };
}

// `noVideo` is yt-dlp's failure on the page itself, handed to loadVideoInfo so
// it goes straight to the page instead of asking yt-dlp again.
function loadEmbeddedVideo(url: string, ytdlPath: string, noVideo: unknown, signal?: AbortSignal) {
  const dumpJson = ytdlpDumpJson(ytdlPath, { signal });
  const fetchHtml = ytdlpFetchPage(ytdlPath, { signal });
  const loading = loadVideoInfo(url, {
    dumpJson: async (target, referer) => {
      signal?.throwIfAborted();
      if (!referer) throw noVideo;
      return dumpJson(target, referer);
    },
    fetchHtml,
  });
  if (!signal) return loading;
  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  return Promise.race([loading, aborted]);
}

function embeddedEntry(video: LoadedVideo, source: string): Entry {
  return {
    ...toEntry(video, video.mediaUrl ?? source),
    referer: video.mediaReferer,
    pageUrl: source,
  };
}

// Whether yt-dlp read anything, counting entries that toEntries leaves out.
function hasEntries(infos: (FlatInfo | null)[]): boolean {
  return infos.some((info) => info && (info.entries ? hasEntries(info.entries) : info.id || info.url));
}

// An item yt-dlp can't read is null in its output. It still prints the rest,
// then exits 1.
function partialResult(stdout: unknown, source: string): ReadResult | undefined {
  if (typeof stdout !== "string") return undefined;
  let info: FlatInfo | null;
  try {
    info = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  return info?.entries && hasEntries(info.entries) ? parseFlat(info, source) : undefined;
}

export async function readLink(source: string, ytdlPath: string, signal?: AbortSignal): Promise<ReadResult> {
  const url = normalizeVideoUrl(source);
  const limit = ["--playlist-end", String(PLAYLIST_LIMIT)];
  // --simulate overrides a --no-simulate in the user's yt-dlp config.
  const args = [...getCommonArgs({ throttle: true }), "--simulate", "--flat-playlist", "-J", ...limit, "--", url];
  log.log("Reading link", { args: args.map(redactUrlSecrets) });
  let stdout: string;
  try {
    ({ stdout } = await execa(ytdlPath, args, { env: getYtdlpEnv(ytdlPath), cancelSignal: signal }));
  } catch (error) {
    if (signal?.aborted) throw error;
    const { stdout: output, stderr } = error as { stdout?: unknown; stderr?: unknown };
    const partial = partialResult(output, source);
    if (partial) {
      const output = typeof stderr === "string" ? redactUrlSecrets(stderr) : undefined;
      log.warn("Read part of a link", {
        source: redactUrlSecrets(source),
        entries: partial.entries.length,
        stderr: output,
      });
      return partial;
    }
    if (typeof stderr !== "string" || !isNoVideoOnPage(stderr)) {
      log.warn("Couldn't read a link", { source: redactUrlSecrets(source), error: errorForLog(error) });
      throw error;
    }
    log.log("No video on the page; looking for an embedded one", { source: redactUrlSecrets(source) });
    try {
      const video = await loadEmbeddedVideo(url, ytdlPath, error, signal);
      return { source, entries: [embeddedEntry(video, source)], preselect: "all" };
    } catch (embeddedError) {
      if (!signal?.aborted)
        log.warn("Found no embedded video", { source: redactUrlSecrets(source), error: errorForLog(embeddedError) });
      throw embeddedError;
    }
  }
  const result = parseFlat(JSON.parse(stdout), source);
  log.log("Read link", {
    source: redactUrlSecrets(source),
    playlist: Boolean(result.playlist),
    entries: result.entries.length,
  });
  return result;
}

function startsTicked({ preselect }: ReadResult, { key }: Entry): boolean {
  return preselect === "all" || preselect.keys.includes(key);
}

// Keeps one of each video, where it is first listed, so one listed twice
// downloads once. A downloadable copy replaces an unavailable one, and the kept
// entry starts ticked if any downloadable copy would have.
export function dedupeEntries(results: ReadResult[]): ReadResult[] {
  const kept = new Map<string, { result: ReadResult; index: number }>();
  const deduped: ReadResult[] = [];
  for (const source of results) {
    const result: ReadResult = { ...source, entries: [] };
    deduped.push(result);
    for (const entry of source.entries) {
      const first = kept.get(entry.key);
      if (!first) {
        kept.set(entry.key, { result, index: result.entries.length });
        result.entries.push(entry);
        continue;
      }
      if (entry.unavailable) continue;
      const { entries, preselect } = first.result;
      if (entries[first.index].unavailable) entries[first.index] = entry;
      if (preselect !== "all" && !preselect.keys.includes(entry.key) && startsTicked(source, entry)) {
        first.result.preselect = { keys: [...preselect.keys, entry.key] };
      }
    }
  }
  return deduped;
}
