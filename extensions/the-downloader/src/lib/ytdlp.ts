import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";
import { execa } from "execa";
import { Video } from "../types.js";
import { withAudioLanguage } from "./audio-language.js";
import { Clip, clipSuffix, sectionArg } from "./clip.js";
import { lacksHardLinks } from "./hard-links.js";
import { PROGRESS_TEMPLATE, YtdlpEvent, parseYtdlpLine } from "./progress.js";
import { compressNumbers } from "./video-numbers.js";
import { SubtitlePick, isSubtitleFile, subtitleArgs } from "./subtitles.js";
import {
  AbortError,
  DEFAULT_IDLE_MS,
  KILL_GRACE_MS,
  MAX_TIMER_MS,
  OnSpawn,
  PausedError,
  RunResult,
  eitherSignal,
  killProcessTree,
  orWithLogin,
  runWithWatchdog,
} from "./run.js";
import {
  LIVE_CAPTURE_NAME,
  LIVE_PROGRESS_TEMPLATE,
  LiveEnd,
  LiveOptions,
  LiveResult,
  RecordingMeter,
  isUpcomingStreamError,
  liveLeftovers,
  liveToolError,
  parseFfmpegStats,
  parseLiveProgress,
  parseWaitLine,
  recordingFiles,
} from "./live.js";
import { SponsorCut, sponsorCategories } from "./sponsorblock.js";
import { PLAYLIST_PICK_LIMIT } from "./limit-constants.js";
import { isSiteBlock, isSiteBlockError } from "./site-block.js";
import { DEFAULT_FILE_NAME, FileName, playlistName, plainName, suffixedName } from "./file-name.js";
import { mediaUrlFailure, parseMediaUrls } from "./media-url.js";
import { ytdlpTarget } from "./url.js";

export { PLAYLIST_PICK_LIMIT };

/**
 * Pull the first JSON object out of yt-dlp's stdout. yt-dlp can emit `[debug]`
 * or `[warning]` lines on stdout before the JSON when its config has tracing
 * on, so a naive `JSON.parse(stdout)` would throw a SyntaxError and the form
 * silently treats the URL as unknown. Scan for the first line that starts with
 * `{` and parse from there.
 */
export function extractDumpJson<T = Video>(stdout: string): T {
  const lines = stdout.split("\n");
  const jsonStart = lines.findIndex((line) => line.trimStart().startsWith("{"));
  if (jsonStart === -1) {
    throw new Error("yt-dlp produced no JSON metadata. Try updating yt-dlp via the Update Libraries action.");
  }
  // `--dump-json` prints one object per line. A playlist prints one per entry:
  // the first is the one the form describes.
  try {
    return JSON.parse(lines[jsonStart]) as T;
  } catch {
    // Not a single line (a wrapped or pretty-printed dump): parse to the end.
    return JSON.parse(lines.slice(jsonStart).join("\n")) as T;
  }
}

/**
 * The `-o` template for a download into `folder`. A `%` in the folder's own
 * name is doubled so yt-dlp doesn't read it as a field (`100% Legal`), and the
 * title is cut to 180 bytes: file names top out at 255 bytes, which a long
 * CJK or Cyrillic title plus `.f137.mp4.part` would pass. `name` is yt-dlp's
 * own template text, or the Video: File Name template (`file-name.ts`), whose
 * default gives exactly the name this always gave.
 */
export function outputTemplateIn(folder: string, name: string | FileName = DEFAULT_FILE_NAME): string {
  return path.join(folder.replace(/%/g, "%%"), typeof name === "string" ? name : plainName(name));
}

/**
 * The `-o` template for a download that isn't the plain whole video: the usual
 * name plus `suffix` (a clip's times, a dubbed soundtrack's language), so it
 * doesn't replace (or get skipped as) the video saved in the same folder.
 */
export function suffixedTemplateIn(folder: string, suffix: string, fileName: FileName = DEFAULT_FILE_NAME): string {
  return outputTemplateIn(folder, suffixedName(fileName, suffix));
}

/** The `-o` template for a clip (see `suffixedTemplateIn`). */
export function clipTemplateIn(folder: string, clip: Clip, fileName: FileName = DEFAULT_FILE_NAME): string {
  return suffixedTemplateIn(folder, clipSuffix(clip), fileName);
}

/**
 * The `-o` template for a playlist: a folder named after it inside `folder`,
 * and its videos numbered in playlist order (`playlistName`). yt-dlp cleans every field's value
 * for a file name, so a title can't add a path of its own.
 */
export function playlistTemplateIn(folder: string, fileName: FileName = DEFAULT_FILE_NAME): string {
  return path.join(folder.replace(/%/g, "%%"), "%(playlist_title,playlist|Playlist).120B", playlistName(fileName));
}

/** What a probe fails with when yt-dlp answers without any video; `isNoMediaError` knows it. */
export const NO_MEDIA_FOUND = "No media found at this link.";

type ProbeOptions = {
  signal?: AbortSignal;
  timeoutMs?: number;
  knownSitesOnly?: boolean;
  /** Only these yt-dlp extractors (see `extractorArgs`). */
  extractors?: string;
  cookiesFromBrowser?: string;
  /** The browser whose login is used once the site has refused a guest (see `orWithLogin`). */
  loginIfRefused?: string;
  /** Called with yt-dlp's pid, so a worker that dies mid-probe leaves a process the next command can end. */
  onSpawn?: OnSpawn;
  /**
   * Answer for a video that has nothing to download yet (`--ignore-no-formats-error`): a stream that hasn't started
   * fails the probe otherwise, with the site's "will begin in …" as the error. Only for a second look at such a link:
   * on every other link it would turn a refusal (a login, a region) into details with nothing to download.
   */
  allowNoFormats?: boolean;
  /** Let yt-dlp read its configuration file (see `ytDlpLead`). */
  useConfig?: boolean;
};

/**
 * Run yt-dlp for a JSON answer and return its stdout. `opts.signal` cancels the
 * run (so a stale probe is killed when the URL changes or the form unmounts),
 * and `opts.timeoutMs` caps total runtime so a wedged extractor can't hang forever.
 * A stderr line `stopOn` accepts ends the run too, failing with that line.
 */
export async function runForJson(
  ytdlPath: string,
  args: string[],
  opts?: ProbeOptions,
  stopOn?: (line: string) => boolean,
): Promise<string> {
  if (opts?.signal?.aborted) throw new AbortError();
  // Cancel and time out by ending the whole process tree: execa's own
  // cancelSignal and timeout kill only yt-dlp itself, which leaves its deno
  // (and on Windows the Python behind the yt-dlp.exe launcher) running.
  const subprocess = execa(ytdlPath, args, {
    env: { ...process.env, PYTHONUNBUFFERED: "1", PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" },
    stdin: "ignore",
    windowsHide: true,
    detached: process.platform !== "win32",
  });
  // What the listener returns is called once the probe has exited: from then on its pid may belong to another process.
  const exited: unknown = subprocess.pid !== undefined ? opts?.onSpawn?.(subprocess.pid) : undefined;
  if (typeof exited === "function") {
    const gone = () => {
      try {
        exited();
      } catch {
        /* a listener that fails must not take the probe down with it */
      }
    };
    void subprocess.then(gone, gone);
  }
  let timedOut = false;
  // SIGTERM first; whatever ignores it (a stalled deno) gets SIGKILL after a
  // grace period, as in runWithWatchdog, so the promise always settles.
  let killTimer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    killProcessTree(subprocess);
    killTimer ??= setTimeout(() => killProcessTree(subprocess, "SIGKILL"), KILL_GRACE_MS);
  };
  const timer =
    opts?.timeoutMs && opts.timeoutMs > 0
      ? setTimeout(
          () => {
            timedOut = true;
            stop();
          },
          Math.min(opts.timeoutMs, MAX_TIMER_MS),
        )
      : undefined;
  opts?.signal?.addEventListener("abort", stop, { once: true });
  let refused: string | undefined;
  if (stopOn) {
    let pending = "";
    // A character can arrive in two chunks (the ’ of "you’re not a bot").
    const decoder = new StringDecoder("utf8");
    subprocess.stderr?.on("data", (chunk: Buffer | string) => {
      const lines = (pending + (typeof chunk === "string" ? chunk : decoder.write(chunk))).split(/\r?\n/);
      pending = lines.pop() ?? "";
      const hit = lines.find(stopOn);
      if (hit && !refused) {
        refused = hit.trim();
        stop();
      }
    });
  }
  try {
    return (await subprocess).stdout;
  } catch (error) {
    if (opts?.signal?.aborted) throw new AbortError();
    if (refused) throw new Error(refused);
    if (timedOut)
      throw new Error(`yt-dlp didn't answer within ${Math.max(1, Math.round((opts?.timeoutMs ?? 0) / 1000))}s.`);
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    if (killTimer) clearTimeout(killTimer);
    opts?.signal?.removeEventListener("abort", stop);
  }
}

/** How many of a playlist's first entries the metadata probe may try before one reads (private ones fail fast). */
const PROBE_ENTRIES = 25;

export function ytDlpEncoding(platform = process.platform): string[] {
  return platform === "win32" ? ["--encoding", "utf-8"] : [];
}

/**
 * The arguments every yt-dlp run starts with. `--ignore-config` first, unless the person asked for their yt-dlp
 * configuration file (Advanced: Use yt-dlp Config File): options in it (another output template, `--paths`,
 * `--restrict-filenames`, a format, `--no-part`) would change what this extension asks for and where it looks for the
 * result. Not given means ignored, so an order written before the preference existed, and any run that forgets to
 * pass it, are on the safe side. Then the encoding Windows needs.
 */
export function ytDlpLead(useConfig?: boolean, platform = process.platform): string[] {
  return [...(useConfig ? [] : ["--ignore-config"]), ...ytDlpEncoding(platform)];
}

/**
 * Fetch yt-dlp metadata for a URL via --dump-json. `denoPath`, when given,
 * points yt-dlp at its JS runtime. See `runForJson` for `opts`.
 */
export async function fetchVideoInfo(
  ytdlPath: string,
  url: string,
  forceIpv4: boolean,
  denoPath?: string,
  opts?: ProbeOptions,
): Promise<Video> {
  if (opts?.loginIfRefused) {
    return orWithLogin(opts, (cookiesFromBrowser) =>
      fetchVideoInfo(ytdlPath, url, forceIpv4, denoPath, { ...opts, cookiesFromBrowser, loginIfRefused: undefined }),
    );
  }
  const target = ytdlpTarget(url, opts?.cookiesFromBrowser);
  const args = [
    ...ytDlpLead(opts?.useConfig),
    forceIpv4 ? "--force-ipv4" : "",
    denoPath ? "--js-runtimes" : "",
    denoPath ? `deno:${denoPath}` : "",
    "--no-playlist",
    // A playlist or channel link would otherwise be read entry by entry before
    // answering: the first video that reads is enough. Not just the first one:
    // a private or removed first video would hide that the link is a playlist,
    // and the form would download it as one video, loose and unnumbered.
    "--playlist-items",
    `1:${PROBE_ENTRIES}`,
    "--ignore-errors",
    "--max-downloads",
    "1",
    opts?.allowNoFormats ? "--ignore-no-formats-error" : "",
    ...extractorArgs(opts),
    ...cookieArgs(opts?.cookiesFromBrowser),
    "--no-warnings",
    "--quiet",
    "--dump-json",
    target,
  ].filter(Boolean);
  let stdout: string;
  try {
    // A site refusing every request (429, YouTube's bot check) would refuse the
    // next entries too: one request each, all failing, deepening the block.
    stdout = await runForJson(ytdlPath, args, opts, isSiteBlockError);
  } catch (error) {
    // `--max-downloads` ends yt-dlp with code 101 once a video is read, and an
    // unreadable entry before it leaves code 1: the JSON printed is the answer.
    const printed = (error as { stdout?: unknown }).stdout;
    if (typeof printed !== "string") throw error;
    try {
      extractDumpJson(printed);
    } catch {
      // Nothing was read (stdout may still hold yt-dlp's debug lines): the failure is the answer.
      throw error;
    }
    stdout = printed;
  }
  // Success with nothing printed: yt-dlp knows the site and found no video on
  // this page of it (an article of a publisher whose player it supports).
  if (!stdout.trim()) throw new Error(NO_MEDIA_FOUND);
  const video = extractDumpJson(stdout);
  // Read through another address: the video's page is still the link that was given.
  return target === url ? video : { ...video, webpage_url: url };
}

/**
 * `fetchVideoInfo`, and for a stream that has not started, which yt-dlp refuses for having nothing to download yet,
 * a second look that answers without formats: its title, `live_status: is_upcoming` and the time it is scheduled
 * for. Every other link costs the one request it always did.
 */
export async function fetchVideoOrUpcomingInfo(
  ytdlPath: string,
  url: string,
  forceIpv4: boolean,
  denoPath?: string,
  opts?: ProbeOptions,
): Promise<Video> {
  try {
    return await fetchVideoInfo(ytdlPath, url, forceIpv4, denoPath, opts);
  } catch (error) {
    if (error instanceof AbortError || !isUpcomingStreamError(error instanceof Error ? error.message : String(error))) {
      throw error;
    }
    return fetchVideoInfo(ytdlPath, url, forceIpv4, denoPath, { ...opts, allowNoFormats: true });
  }
}

/** What `fetchMediaUrls` asks for: the link and the choice a download of it would make, with the same settings. */
export type MediaUrlOptions = {
  url: string;
  /** The `"<download>#<target>"` format a download would get (`composeVideoFormat`, an exact format, audio). */
  format: string;
  /** The soundtrack picked, where the video has several. */
  audioLanguage?: string;
  /** For the format choice to be a download's: yt-dlp picks streams to merge only when it can merge them. */
  ffmpegPath?: string;
  denoPath?: string;
  cookiesFromBrowser?: string;
  loginIfRefused?: string;
  forceIpv4?: boolean;
  extractors?: string;
  knownSitesOnly?: boolean;
  useConfig?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
};

/**
 * yt-dlp arguments that print the address of each stream a download of the link would fetch (`--print urls`, one
 * line per requested format: one, or the video's and the audio's), and download nothing (`--simulate`). The same
 * lead, cookies, IPv4, runtime, extractors and format as the download; one video only (`--no-playlist`, and the
 * first entry of a link that is a list anyway), so it can never walk a playlist.
 */
export function buildMediaUrlArgs(o: MediaUrlOptions): string[] {
  return [
    ...ytDlpLead(o.useConfig),
    ...(o.ffmpegPath ? ["--ffmpeg-location", o.ffmpegPath] : []),
    "--no-playlist",
    "--playlist-items",
    "1",
    ...extractorArgs(o),
    ...cookieArgs(o.cookiesFromBrowser),
    ...(o.forceIpv4 ? ["--force-ipv4"] : []),
    ...(o.denoPath ? ["--js-runtimes", `deno:${o.denoPath}`] : []),
    "--format",
    formatSelector(o.format, o.audioLanguage),
    "--simulate",
    "--no-warnings",
    "--print",
    "urls",
    ytdlpTarget(o.url, o.cookiesFromBrowser),
  ];
}

/**
 * The direct media URLs of what a download of `o.url` with `o.format` would fetch: one request to the site, as
 * reading the link's details is, and nothing downloaded. A site block ends it at once, as it ends a probe. Rejects
 * with an `AbortError` on `o.signal`, or with an error whose text names no media URL (`mediaUrlFailure`): they carry
 * signatures and the asking computer's address.
 */
export async function fetchMediaUrls(ytdlPath: string, o: MediaUrlOptions): Promise<string[]> {
  let stdout: string;
  try {
    stdout = await orWithLogin(o, (cookiesFromBrowser) =>
      runForJson(ytdlPath, buildMediaUrlArgs({ ...o, cookiesFromBrowser }), o, isSiteBlockError),
    );
  } catch (error) {
    throw mediaUrlFailure(error);
  }
  const urls = parseMediaUrls(stdout);
  if (urls.length === 0) throw new Error("yt-dlp gave no media URL for this choice.");
  return urls;
}

/** One video of a playlist, as the Download form lists it. `index` is its 1-based place in the playlist. */
export type PlaylistEntry = { index: number; title: string; duration?: number };

export type PlaylistInfo = {
  title?: string;
  entries: PlaylistEntry[];
  /** True when the playlist has more videos than `PLAYLIST_PICK_LIMIT`; `entries` are its first ones. */
  truncated: boolean;
  /**
   * The lists inside the link, when it holds several instead of videos: a
   * channel's tabs (Videos, Live, Shorts). `entries` is empty then: yt-dlp's
   * `--playlist-items` would count places in every one of those lists at once,
   * so there are no single videos to pick.
   */
  lists?: string[];
};

/** True when the probed video is the first entry of a playlist or channel link, not a single video. */
export function isPlaylistProbe(video: Video | undefined): boolean {
  return video?.playlist_index != null;
}

/** yt-dlp arguments that list a playlist's videos without reading each one. */
export function buildPlaylistArgs(o: {
  url: string;
  forceIpv4?: boolean;
  denoPath?: string;
  cookiesFromBrowser?: string;
  limit?: number;
  useConfig?: boolean;
}): string[] {
  const limit = o.limit ?? PLAYLIST_PICK_LIMIT;
  return [
    ...ytDlpLead(o.useConfig),
    "--flat-playlist",
    // One more than is listed, to know whether there are more.
    "--playlist-end",
    String(limit + 1),
    ...(o.forceIpv4 ? ["--force-ipv4"] : []),
    ...(o.denoPath ? ["--js-runtimes", `deno:${o.denoPath}`] : []),
    ...cookieArgs(o.cookiesFromBrowser),
    "--no-warnings",
    "--quiet",
    "--dump-single-json",
    o.url,
  ];
}

/** Read `--flat-playlist --dump-single-json` output. Entries keep their place in the playlist as `index`. */
export function parsePlaylist(json: unknown, limit = PLAYLIST_PICK_LIMIT): PlaylistInfo {
  const list = json as { title?: unknown; entries?: unknown } | null;
  const all = Array.isArray(list?.entries) ? list.entries : [];
  const listTitle = typeof list?.title === "string" && list.title.trim() ? list.title.trim() : undefined;
  // A list inside the list: it carries its own entries, or (unexpanded) points at a channel tab.
  const nested = all.filter((entry) => {
    const e = entry as { entries?: unknown; ie_key?: unknown } | null;
    return Array.isArray(e?.entries) || (typeof e?.ie_key === "string" && /Tab$/.test(e.ie_key));
  });
  if (nested.length > 0) {
    const lists = nested.map((entry, i) => {
      const title = (entry as { title?: unknown }).title;
      return typeof title === "string" && title.trim() ? title.trim() : `List ${i + 1}`;
    });
    return { title: listTitle, entries: [], truncated: false, lists };
  }
  const entries = all.slice(0, limit).map((entry, i): PlaylistEntry => {
    const e = (entry ?? {}) as { title?: unknown; duration?: unknown; id?: unknown };
    const title = typeof e.title === "string" && e.title.trim() ? e.title.trim() : undefined;
    return {
      index: i + 1,
      title: title ?? (typeof e.id === "string" ? e.id : `Video ${i + 1}`),
      duration: typeof e.duration === "number" && e.duration > 0 ? e.duration : undefined,
    };
  });
  return { title: listTitle, entries, truncated: all.length > limit };
}

/** List the videos of a playlist or channel link (see `buildPlaylistArgs`). */
export async function fetchPlaylist(
  ytdlPath: string,
  url: string,
  forceIpv4: boolean,
  denoPath?: string,
  opts?: ProbeOptions & { limit?: number },
): Promise<PlaylistInfo> {
  const limit = opts?.limit ?? PLAYLIST_PICK_LIMIT;
  const list = (cookiesFromBrowser?: string) =>
    runForJson(
      ytdlPath,
      buildPlaylistArgs({ url, forceIpv4, denoPath, cookiesFromBrowser, limit, useConfig: opts?.useConfig }),
      opts,
    );
  return parsePlaylist(extractDumpJson<unknown>(await orWithLogin(opts ?? {}, list)), limit);
}

const LIVE_STATUSES = new Set(["is_live", "is_upcoming", "post_live"]);

/**
 * True when yt-dlp metadata marks the URL as a stream that is live, upcoming,
 * or over but not yet processed into a video. A recording of a past stream
 * (`was_live`) is an ordinary video; an absent or `null` status means not live.
 */
export function isLiveStream(video: Video): boolean {
  return LIVE_STATUSES.has(video.live_status ?? "");
}

/** A download that yt-dlp skipped because the stream is live right now. */
export class LiveStreamError extends Error {
  constructor(message = "Live streams are not supported") {
    super(message);
    this.name = "LiveStreamError";
  }
}

/**
 * yt-dlp's site extractors only, without the generic page reader: for links the
 * AI picked, so a page can't point yt-dlp at whatever it embeds or redirects to
 * (a router, cloud metadata).
 */
const KNOWN_SITES_ONLY = ["--use-extractors", "default,-generic"];

/**
 * `--use-extractors` for a run: the named `extractors` alone, or every site
 * extractor without the generic one (`knownSitesOnly`). `extractors` is for a
 * video on a gallery site (see `galleryVideoExtractors`).
 */
function extractorArgs(o: { extractors?: string; knownSitesOnly?: boolean } | undefined): string[] {
  if (o?.extractors) return ["--use-extractors", o.extractors];
  return o?.knownSitesOnly ? KNOWN_SITES_ONLY : [];
}

/** `--cookies-from-browser <spec>` for a resolved browser spec; nothing when none is set. */
function cookieArgs(spec: string | undefined): string[] {
  return spec ? ["--cookies-from-browser", spec] : [];
}

/**
 * The `--format` selector for a `"<download>#<target>"` format and a picked soundtrack, as a download asks for it.
 * Without a selector yt-dlp would download its default best video+audio and strip the audio, many times the bytes
 * needed; `/best` covers sites that publish no audio-only stream. A picked soundtrack has no `/best` behind it: that
 * file would be in the site's default language.
 */
export function formatSelector(format: string, audioLanguage?: string): string {
  const downloadFormat = format.split("#")[0];
  if (downloadFormat === "bestaudio")
    return audioLanguage ? withAudioLanguage("bestaudio", audioLanguage) : "bestaudio/best";
  return audioLanguage ? withAudioLanguage(downloadFormat, audioLanguage) : downloadFormat;
}

/** Files yt-dlp can embed a cover image into (`--embed-thumbnail` fails the download for any other). */
const THUMBNAIL_TARGETS = new Set(["mp3", "m4a", "opus", "flac", "mp4", "mkv", "mka", "ogg", "m4v", "mov"]);

export type VideoDownloadArgs = {
  url: string;
  format: string;
  outputTemplate: string;
  ffmpegPath: string;
  denoPath?: string;
  /** Idle-watchdog window in ms. Defaults to DEFAULT_IDLE_MS if omitted. */
  idleMs?: number;
  /** Aborting cancels the download mid-flight (used by the form's Stop action and unmount cleanup). */
  abortSignal?: AbortSignal;
  /**
   * Aborting ends the download for a resume (see `runVideoDownload`): the tool is ended as for a stop, but its partial
   * files stay. Not for a live recording, which ignores it.
   */
  pauseSignal?: AbortSignal;
  /** Leave out yt-dlp's generic page reader (see `KNOWN_SITES_ONLY`). */
  knownSitesOnly?: boolean;
  /** Only these yt-dlp extractors (see `extractorArgs`). */
  extractors?: string;
  /** A browser spec whose logins yt-dlp uses for videos that need a login. */
  cookiesFromBrowser?: string;
  /** The browser whose login is used once the site has refused a guest (see `orWithLogin`). */
  loginIfRefused?: string;
  /** Write the title, artist, date and chapters into the file, and the thumbnail as its cover where the format has one. */
  embedMetadata?: boolean;
  /** Which segments to cut out with SponsorBlock's community data (YouTube only; yt-dlp asks sponsor.ajay.app). */
  sponsorCut?: SponsorCut;
  /** The Force IPv4 preference: the download must use it too, not only the metadata fetch. */
  forceIpv4?: boolean;
  /** Download only this part of the video. */
  clip?: Clip;
  /** A caption track to embed in the video or save next to it. */
  subtitles?: SubtitlePick;
  /** The soundtrack to take when the video has several (`de-DE`); the site's original when unset. */
  audioLanguage?: string;
  /**
   * The link is a playlist or channel and is downloaded as one: `items` are the
   * 1-based places of the videos to fetch (all of them — or up to `maxItems` —
   * when empty or missing).
   */
  playlist?: { items?: number[]; maxItems?: number };
  /**
   * yt-dlp's download archive for this playlist (see `playlist-archive.ts`):
   * finished videos are recorded there, and skipped when the playlist is
   * downloaded again. Only used with `playlist`.
   */
  downloadArchive?: string;
  /** Polite yt-dlp delays (seconds) between playlist items and metadata requests. */
  sleep?: { requests?: number; interval?: number; maxInterval?: number };
  /** Polite yt-dlp delay (seconds) before fetching subtitles. */
  sleepSubtitles?: number;
  /**
   * Called each time a finished file is moved into place, with how many this run has saved and that file's path (lets
   * callers track partial progress on abort).
   */
  onFileSaved?: (count: number, filePath: string) => void;
  /** Called once with yt-dlp's pid right after it starts (see `OnSpawn`). */
  onSpawn?: OnSpawn;
  /** Called with a fresh copy of what a stop would have to undo, whenever any of its lists changes. */
  onCleanupState?: (state: CleanupState) => void;
  /**
   * The link is a live stream and is recorded (see `runVideoDownload`): until it ends, `finishSignal` fires or
   * `live.maxSeconds` of it are recorded. Without it a live stream is skipped, as it always was.
   */
  live?: LiveOptions;
  /** Aborting it ends a recording and keeps it (Stop and Save); `abortSignal` ends it and discards it. Only with `live`. */
  finishSignal?: AbortSignal;
  /**
   * Only with `live`: called with every file that may hold the recording (`recordingFiles`, and the file a
   * from-start recording's streams are merged into), existing or not, each time yt-dlp names a new one, so a
   * recording whose worker dies can be found and finished.
   */
  onRecordingFiles?: (files: string[]) => void;
  /**
   * Let yt-dlp read its configuration file (see `ytDlpLead`). Travels in a job's order: one written without it, by
   * an older version included, ignores the file.
   */
  useConfig?: boolean;
  /**
   * `outputTemplate` names the file with a Video: File Name template other than the default (`customName` of
   * `file-name.ts`): a cover to embed is then fetched in a folder of its own (`coverFolderArgs`), since the name it
   * would get beside the video can be any picture's. Not given: the default's name and its cover, as always.
   */
  customName?: boolean;
};

export type ShieldedImage = { file: string; keep: string; size: number; mtimeMs: number };
/** What a stopped or crashed run leaves to undo. */
export type CleanupState = {
  destinations: string[];
  mergeTargets: string[];
  /** Cover images and caption tracks written for the video in progress. */
  extras: string[];
  /** Files yt-dlp deleted or wrote under a saved picture's name. */
  touched: string[];
  shield: ShieldedImage[];
  /**
   * The cover folder the run writes in (`coverFolderArgs`), named from the start: a pause or a crash before yt-dlp
   * printed a path inside it must still find it, and only a folder named here is ever emptied (a download folder of
   * the person's may be named like one). Only on a run that has one.
   */
  coverFolder?: string;
  /** Files of `coverFolder` that are complete media whenever they exist under this name (`discardCoverFolder`). */
  finished?: string[];
  /**
   * A direct file's `.part`, by its exact path: a pause keeps it for the resume, a stop or a dead worker's cleanup
   * removes it. Unlike `extras`, a pause that has to end a worker leaves it. Only on a run that has one.
   */
  parts?: string[];
};

/** A run that has left nothing to undo. Never mutated. */
export const EMPTY_CLEANUP: CleanupState = { destinations: [], mergeTargets: [], extras: [], touched: [], shield: [] };

/** A copy: `EMPTY_CLEANUP` is shared and its arrays must never be handed out. */
export function emptyCleanup(): CleanupState {
  return {
    destinations: [...EMPTY_CLEANUP.destinations],
    mergeTargets: [...EMPTY_CLEANUP.mergeTargets],
    extras: [...EMPTY_CLEANUP.extras],
    touched: [...EMPTY_CLEANUP.touched],
    shield: EMPTY_CLEANUP.shield.map((image) => ({ ...image })),
  };
}

/** A state's cover folder and its finished files, as copies, or nothing: a run without one keeps its old shape. */
export function coverFolderPart(state: Pick<CleanupState, "coverFolder" | "finished">): Partial<CleanupState> {
  return state.coverFolder ? { coverFolder: state.coverFolder, finished: [...(state.finished ?? [])] } : {};
}

/**
 * What a paused run leaves for a stop of the paused download to undo: its partial files and its cover folder, which
 * keeps them. Nothing to put back: the pause put the pictures back.
 */
export function pausedCleanup(state: CleanupState): CleanupState {
  return {
    ...emptyCleanup(),
    destinations: [...state.destinations],
    mergeTargets: [...state.mergeTargets],
    ...coverFolderPart(state),
    ...partsOf(state),
  };
}

/** A state's direct-file parts, as a field to spread: nothing when it has none. */
export function partsOf(state: Pick<CleanupState, "parts">): Partial<CleanupState> {
  return state.parts?.length ? { parts: [...state.parts] } : {};
}

/**
 * Sentinel prefix wrapped around the final filepath so it can be picked out of
 * yt-dlp's mixed stdout deterministically. Without the tag we relied on "first
 * char is `/`", which matched intermediate post-processor lines like
 * `[ExtractAudio] Destination: /…` and could overwrite the real after_move
 * path. The tag is opaque enough that no extractor's own output prints it.
 */
const FILEPATH_TAG = "THE-DOWNLOADER-FILEPATH:";
const FILEPATH_LINE_RE = new RegExp(`^${FILEPATH_TAG}(.+)$`);

/**
 * Build yt-dlp CLI args for a media download. `format` is a `"<download>#<target>"`
 * pair: when the download half is `bestaudio` the audio is extracted to the target
 * audio format, otherwise the video streams are downloaded and **remuxed** into the
 * target container with `--merge-output-format`.
 *
 * Remuxing copies the streams (fast, lossless). The old `--recode-video` forced a
 * full re-encode that ran ffmpeg silently for minutes, tripping the idle watchdog
 * mid-encode and leaving a half-written file behind. The format selector already
 * steers toward container-compatible codecs (see `videoFormatSelector`), so a copy
 * is all that's needed.
 *
 * `--no-playlist` keeps the download in lock-step with `fetchVideoInfo` (also
 * called with it): a `watch?v=…&list=…` URL downloads the single video whose
 * title and live-status the form inspected, not the whole playlist. A pure
 * playlist URL (no video reference) still downloads every entry — or, with
 * `playlist.items`, the entries picked in the form (`--playlist-items`).
 *
 * `--download-sections` fetches only `clip`. `--force-keyframes-at-cuts`
 * re-encodes around the cuts so the clip starts and ends on the asked second:
 * a plain stream copy can only cut at a keyframe, seconds early, and leaves a
 * frozen picture at the start in many players.
 *
 * `--match-filter !is_live` skips a stream that is live right now, whichever
 * command started the download: progress keeps arriving from a live stream, so
 * the idle watchdog would never stop it. yt-dlp then exits 0 with a "does not
 * pass filter" line, which `runVideoDownload` turns into a `LiveStreamError`
 * when nothing was downloaded (a playlist keeps its other entries).
 *
 * `--newline` makes yt-dlp terminate each progress update with a real newline.
 * On a pipe (non-TTY) it otherwise redraws progress with bare `\r`, which a
 * line-buffered reader would sit on until the download finished.
 *
 * `--progress-template` swaps the human progress line for raw byte counts,
 * speed and ETA (see `PROGRESS_TEMPLATE`), which the download view charts.
 * `--print` implies `--quiet`, which would also hide the `[info] … format(s)`,
 * `[download] Destination` and `[Merger]` lines the view uses to tell streams
 * and the merge step apart; `--no-quiet` (yt-dlp 2023.07+) brings them back.
 *
 * With `live` the stream is recorded instead (see `liveArgs`).
 */
function playlistMax(a: VideoDownloadArgs): number | undefined {
  const max = a.playlist?.maxItems;
  return max && Number.isInteger(max) && max > 0 ? max : undefined;
}

function pickedItems(a: VideoDownloadArgs): number[] {
  return (a.playlist?.items ?? []).filter((n) => Number.isInteger(n) && n > 0);
}

/**
 * The most new videos this run may save (`--max-downloads`), when the list is
 * downloaded by itself with a per-run limit and has its archive. yt-dlp then
 * ends with `MAX_DOWNLOADS_EXIT` once that many are saved.
 */
export function downloadCap(a: VideoDownloadArgs): number | undefined {
  return a.playlist && a.downloadArchive && pickedItems(a).length === 0 ? playlistMax(a) : undefined;
}

/** yt-dlp's exit code when `--max-downloads` ended the run: it did as asked. */
const MAX_DOWNLOADS_EXIT = 101;

export function buildVideoDownloadArgs(a: VideoDownloadArgs): string[] {
  if (a.live) return liveArgs(a, a.live);
  const [downloadFormat, target] = a.format.split("#");
  // WebM and WAV have no cover image; asking for one there fails the whole download.
  const cover = Boolean(a.embedMetadata) && THUMBNAIL_TARGETS.has(target);
  // A name of the Video: File Name template: its cover can't be fetched beside the video (see `coverFolderArgs`).
  const coverFolder = cover && a.customName ? coverFolderArgs(a) : undefined;
  const args = [
    ...ytDlpLead(a.useConfig),
    ...(coverFolder ?? ["-o", a.outputTemplate]),
    "--ffmpeg-location",
    a.ffmpegPath,
    "--no-playlist",
    "--match-filter",
    "!is_live",
    ...extractorArgs(a),
    ...cookieArgs(a.cookiesFromBrowser),
    ...(a.forceIpv4 ? ["--force-ipv4"] : []),
  ];
  if (a.denoPath) {
    args.push("--js-runtimes", `deno:${a.denoPath}`);
  }
  if (a.embedMetadata) {
    args.push("--embed-metadata");
    // Without a folder of its own for a custom name's cover, no cover: it would take a picture's name (see above).
    if (cover && (coverFolder || !a.customName)) args.push("--embed-thumbnail");
    // A clip has its own clock: the whole video's chapters would go in as a
    // track as long as the video, and players would show that as its length.
    if (a.clip) args.push("--no-embed-chapters");
  }
  // Not for a clip: SponsorBlock's times are the whole video's, and the clip's own clock starts at its cut.
  const removed = a.clip ? [] : sponsorCategories(a.sponsorCut);
  if (removed.length > 0) args.push("--sponsorblock-remove", removed.join(","));
  if (a.clip) args.push("--download-sections", sectionArg(a.clip), "--force-keyframes-at-cuts");
  if (a.playlist && a.downloadArchive) args.push("--download-archive", a.downloadArchive);
  if (a.playlist) {
    const max = playlistMax(a);
    const picked = pickedItems(a);
    if (picked.length > 0) {
      const unique = [...new Set(picked)].sort((x, y) => x - y);
      const capped = max ? unique.slice(0, max) : unique;
      // A long pick (Video Numbers like 1-20000) goes as ranges: one by one it
      // could pass Windows' 32,767-character command line. Same videos either way.
      args.push("--playlist-items", capped.length > 50 ? compressNumbers(capped) : capped.join(","));
    } else if (downloadCap(a)) {
      // With the archive the limit counts the videos this run saves: the saved ones are
      // skipped without a request, so each run goes on with the next ones.
      args.push("--max-downloads", String(max));
    } else if (max) {
      // Without it, the list's first videos: a count would only meet the same files again.
      args.push("--playlist-items", `1-${max}`);
    }
  }
  if (a.sleep?.requests && a.sleep.requests > 0) args.push("--sleep-requests", String(a.sleep.requests));
  if (a.sleep?.interval && a.sleep.interval > 0) {
    args.push("--sleep-interval", String(a.sleep.interval));
    if (a.sleep.maxInterval && a.sleep.maxInterval >= a.sleep.interval) {
      args.push("--max-sleep-interval", String(a.sleep.maxInterval));
    }
  }
  if (downloadFormat === "bestaudio") {
    // See `formatSelector` for the selector.
    args.push("--format", formatSelector(a.format, a.audioLanguage), "--extract-audio", "--audio-format", target);
    args.push("--audio-quality", "0");
  } else {
    // "webm/mkv": when the selector had to fall back to streams WebM can't hold
    // (e.g. H.264 + AAC), yt-dlp merges into mkv instead of failing the merge.
    const selector = formatSelector(a.format, a.audioLanguage);
    args.push("--format", selector, "--merge-output-format", target === "webm" ? "webm/mkv" : target);
    // Captions go with a whole video only: an extracted audio file has no place
    // for them, and a clip's would keep the whole video's timing.
    if (a.subtitles && !a.clip) {
      args.push(...subtitleArgs(a.subtitles));
      if (a.sleepSubtitles && a.sleepSubtitles > 0) args.push("--sleep-subtitles", String(a.sleepSubtitles));
    }
  }
  args.push(
    "--no-quiet",
    "--progress",
    "--newline",
    "--progress-template",
    PROGRESS_TEMPLATE,
    "--print",
    `after_move:${FILEPATH_TAG}%(filepath)s`,
    ytdlpTarget(a.url, a.cookiesFromBrowser),
  );
  return args;
}

/**
 * yt-dlp arguments that record a live stream. No `--match-filter !is_live`, which is there to skip one. None of
 * what a stream has no use for or that would put the recording at risk: a clip, SponsorBlock and captions have
 * no fixed video to apply to, and embedding metadata or a cover would have yt-dlp rewrite the recording after
 * the stop (the finishing step writes the title and link itself). Audio is recorded as the stream has it,
 * without `--extract-audio`: converting hours of it would run after the stop, past any grace, and the
 * finishing step converts it from the recording or from what a hard stop left. `--live-from-start` and
 * `--wait-for-video` as asked. The progress line carries the fragment fields too (`LIVE_PROGRESS_TEMPLATE`),
 * by which a from-start recording is measured. The rest, the format selector, cookies, IPv4, the JS runtime
 * and the `after_move` print, is a video's.
 */
function liveArgs(a: VideoDownloadArgs, live: LiveOptions): string[] {
  const args = [
    ...ytDlpLead(live.segmentSeconds ? false : a.useConfig),
    "-o",
    live.segmentSeconds ? LIVE_CAPTURE_NAME : a.outputTemplate,
    "--ffmpeg-location",
    a.ffmpegPath,
    "--no-playlist",
    ...extractorArgs(a),
    ...cookieArgs(a.cookiesFromBrowser),
    ...(a.forceIpv4 ? ["--force-ipv4"] : []),
  ];
  if (a.denoPath) args.push("--js-runtimes", `deno:${a.denoPath}`);
  if (live.fromStart) args.push("--live-from-start");
  if (live.segmentSeconds) {
    const duration = live.maxSeconds ? `-t ${live.maxSeconds} ` : "";
    const segments = `-f segment -segment_format matroska -segment_time ${live.segmentSeconds} -reset_timestamps 1 -segment_start_number 1 Part-%05d.mkv`;
    args.push(
      "--fixup",
      "never",
      "--downloader",
      "ffmpeg",
      "--downloader-args",
      `ffmpeg_o:${duration}${segments} -f ffmetadata`,
    );
  }
  if (live.wait) args.push("--wait-for-video", `${live.wait.min}-${live.wait.max}`);
  const [downloadFormat, target] = a.format.split("#");
  if (downloadFormat === "bestaudio") {
    args.push("--format", formatSelector(a.format, a.audioLanguage));
  } else {
    // A from-start recording's streams are merged by yt-dlp after the stop, as a video's are.
    const selector = formatSelector(a.format, a.audioLanguage);
    const mergeFormat = live.segmentSeconds ? "mkv" : target === "webm" ? "webm/mkv" : target;
    args.push("--format", selector, "--merge-output-format", mergeFormat);
  }
  args.push(
    "--no-quiet",
    "--progress",
    "--newline",
    "--progress-template",
    LIVE_PROGRESS_TEMPLATE,
    "--print",
    `after_move:${FILEPATH_TAG}%(filepath)s`,
    ytdlpTarget(a.url, a.cookiesFromBrowser),
  );
  return args;
}

/** The start of a cover folder's name (`coverFolderArgs`): no file name the extension or a person gives looks so. */
const COVER_FOLDER_PREFIX = ".the-downloader-";
const COVER_FOLDER_RE = /^\.the-downloader-[0-9a-f]{12}$/;

/**
 * Whether yt-dlp reads `folder`, given as `-P home:`, as exactly this folder. It strips the value's surrounding
 * whitespace, expands a leading `~`, and expands variables: `$VAR` everywhere, and on Windows `%VAR%` too, where
 * doubling would not help either, since Windows' expansion leaves everything after a `'` as it is, doubled or not.
 * A root has no folder to split off. None of these can be written so that yt-dlp reads them back unchanged.
 */
function exactHome(folder: string, platform: NodeJS.Platform): boolean {
  const p = platform === "win32" ? path.win32 : path.posix;
  if (!p.isAbsolute(folder) || p.dirname(folder) === folder || p.parse(folder).root === folder) return false;
  if (/^\s|\s$/.test(folder) || folder.startsWith("~") || folder.includes("$")) return false;
  return !(platform === "win32" && folder.includes("%"));
}

/**
 * The output arguments of a download named by a Video: File Name template whose cover is embedded. yt-dlp writes
 * the cover it fetches as the video's name with the picture's extension (`Holiday.jpg` for `Holiday.mp4`), deleting
 * a file of that name first, and with a custom name that can be any picture of the person's (`{title}` gives
 * `Holiday`). It writes it in its temporary folder (`-P temp:`), and checks and deletes the cover's final name as
 * well, which the typed `thumbnail:` template sets. So the download is written in a folder of its own inside the
 * folder (`.the-downloader-<hash>`, named after the download so a pause and resume find its `.part`), the cover's
 * final name is in it too, and yt-dlp moves only the finished video out (`[MoveFiles]`): nothing the person keeps
 * there can be touched. `-P` needs a relative `-o`, so the template is split at its first field. A playlist's own
 * picture, which yt-dlp would write beside its videos and leave there, is not written (`pl_thumbnail:`). Undefined
 * when the template has no folder of plain text to split off (no name this extension builds), or one yt-dlp would
 * read as another folder (`exactHome`): the download is then named as without a cover folder, and gets no cover.
 * Whatever ends the run, the folder goes with it, except for a pause (`discardCoverFolder`).
 */
export function coverFolderArgs(
  a: Pick<VideoDownloadArgs, "url" | "outputTemplate" | "format">,
  platform = process.platform,
): string[] | undefined {
  const p = platform === "win32" ? path.win32 : path.posix;
  const parts = a.outputTemplate.split(platform === "win32" ? /[\\/]/ : "/");
  // The folder is the parts before the first field (a `%` left once the doubled ones are taken out).
  const firstField = parts.findIndex((part) => part.replace(/%%/g, "").includes("%"));
  if (firstField <= 0) return undefined;
  const home = parts.slice(0, firstField).join(p.sep).replace(/%%/g, "%");
  const name = parts.slice(firstField).join(p.sep);
  if (!exactHome(home, platform)) return undefined;
  const key = createHash("sha1").update(`${a.url}\n${a.outputTemplate}\n${a.format}`).digest("hex").slice(0, 12);
  const folder = `${COVER_FOLDER_PREFIX}${key}`;
  return [
    "-P",
    `home:${home}`,
    "-P",
    `temp:${folder}`,
    "-o",
    name,
    "-o",
    `thumbnail:${folder}${p.sep}%(id)s.cover.%(ext)s`,
    "-o",
    "pl_thumbnail:",
  ];
}

/** The cover folder `coverFolderArgs` put in `args`, as a path, with the folder it is in, or undefined. */
function coverFolderOf(args: string[]): { home: string; folder: string } | undefined {
  const home = args.find((arg, i) => args[i - 1] === "-P" && arg.startsWith("home:"));
  const temp = args.find((arg, i) => args[i - 1] === "-P" && arg.startsWith("temp:"));
  if (!home || !temp) return undefined;
  // `-P home:` is only ever a folder yt-dlp reads as it is written (`exactHome`).
  return { home: home.slice(5), folder: path.join(home.slice(5), temp.slice(5)) };
}

/** A real folder, not a link to one, nor anything else. */
function isRealFolder(folder: string): boolean {
  try {
    return fs.lstatSync(folder).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Move `from` to `to`, or to `to` with ` (2)`, ` (3)`… before its extension when that name is taken: never over a
 * file. A hard link claims the name atomically (it fails on a name taken meanwhile); where links are not supported,
 * a rename to a name just seen free. Returns where the file is now.
 */
function moveToFreeName(from: string, to: string): string {
  const ext = path.extname(to);
  const base = path.join(path.dirname(to), path.basename(to, ext));
  const taken = (candidate: string) => {
    try {
      fs.lstatSync(candidate);
      return true;
    } catch {
      return false;
    }
  };
  for (let n = 1; n < 1000; n++) {
    const candidate = n === 1 ? to : `${base} (${n})${ext}`;
    if (taken(candidate)) continue;
    try {
      fs.linkSync(from, candidate);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "EEXIST") continue;
      if (!lacksHardLinks(error)) throw error;
      if (taken(candidate)) continue;
      fs.renameSync(from, candidate);
      return candidate;
    }
    fs.unlinkSync(from);
    return candidate;
  }
  throw new Error(`No free name for ${to}`);
}

/** Delete what is in `folder` and the folders in it, without following a link, except the files in `keep`. */
function emptyFolder(folder: string, keep: Set<string>): void {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    try {
      // A `Dirent` describes the entry itself: a link to a folder is a link here, and is removed as one.
      if (entry.isDirectory()) {
        emptyFolder(file, keep);
        fs.rmdirSync(file);
      } else if (!keep.has(file)) {
        fs.rmSync(file, { force: true });
      }
    } catch {
      /* still locked, or holds a file that stays: its folder stays too */
    }
  }
}

/**
 * End a cover folder (`coverFolderArgs`) once its run has ended other than by a pause: when it succeeded, failed,
 * was stopped, refused by the site, or its worker died. A finished file in it is moved out to the folder `home` the
 * download goes to, where it would have landed (in a playlist's folder there too), never over a file: a step after
 * the download that failed (a cover ffmpeg can't embed) leaves the whole video here, and the same failure with the
 * default name leaves it in the download folder, where it is kept too. Everything else is this download's own,
 * partial files, a cover, captions, and goes, and then the folder. `finished` are the files that are complete
 * whenever they exist under their name (see `runVideoDownload`); no other file is moved out, since a `.part`, a
 * stream waiting for its merge or a half-written conversion is of no use to anyone. Touches nothing unless `folder`
 * is named as a cover folder is, is a real folder (not a link) and lies directly in `home`. Returns the files moved
 * out, where they are now.
 */
export function discardCoverFolder(folder: string, finished: Iterable<string>, home = path.dirname(folder)): string[] {
  const own = path.resolve(folder);
  if (!COVER_FOLDER_RE.test(path.basename(own)) || path.dirname(own) !== path.resolve(home)) return [];
  if (!isRealFolder(own)) return [];
  const moved: string[] = [];
  // A finished file that could not be moved stays, and with it the folder: it is never deleted.
  const stays = new Set<string>();
  for (const file of new Set(Array.from(finished, (f) => path.resolve(f)))) {
    const relative = path.relative(own, file);
    const parts = relative.split(path.sep);
    // Directly in the folder, or in a playlist's folder in it; nothing reached through a link.
    if (relative.startsWith("..") || path.isAbsolute(relative) || parts.length > 2) continue;
    if (parts.length === 2 && !isRealFolder(path.join(own, parts[0]))) continue;
    try {
      if (!fs.lstatSync(file).isFile()) continue;
    } catch {
      continue;
    }
    try {
      const target = path.join(path.dirname(own), relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      moved.push(moveToFreeName(file, target));
    } catch {
      stays.add(file);
    }
  }
  try {
    emptyFolder(own, stays);
    fs.rmdirSync(own);
  } catch {
    /* a file that stays keeps its folder */
  }
  return moved;
}

/** `discardCoverFolder` for the cover folder a run's recorded state names. */
export function discardCoverFolderOf(state: Pick<CleanupState, "coverFolder" | "finished">): void {
  if (state.coverFolder) discardCoverFolder(state.coverFolder, state.finished ?? []);
}

/** The cover folders (`coverFolderArgs`) that `files` are in, directly or in a playlist's folder inside one. */
function coverFoldersOf(files: string[]): Set<string> {
  const folders = new Set<string>();
  for (const file of files) {
    const parent = path.dirname(file);
    for (const dir of [parent, path.dirname(parent)]) {
      if (COVER_FOLDER_RE.test(path.basename(dir))) folders.add(dir);
    }
  }
  return folders;
}

/** Remove `folder` and the folders inside it when no file is left in them; a file keeps its folder. */
function removeEmptyFolders(folder: string): void {
  try {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) removeEmptyFolders(path.join(folder, entry.name));
    }
    fs.rmdirSync(folder);
  } catch {
    /* not empty, or already gone */
  }
}

export type VideoDownloadResult = {
  /** The file saved; for a playlist, the last one. Empty when yt-dlp didn't report it. */
  filePath: string;
  /** Every file saved, in order: one, or a playlist's videos. */
  files: string[];
  /** How many videos the playlist download set out to fetch, when yt-dlp said (not for a link with several lists). */
  total?: number;
  /** yt-dlp's error output when a playlist saved some videos and failed others. */
  failure?: string;
  /** A playlist's videos skipped because the download archive says they are saved already. */
  alreadySaved?: number;
  /**
   * The site refused further downloads (HTTP 429, YouTube's bot check), so the
   * playlist was stopped there instead of failing each of the remaining videos.
   */
  blocked?: boolean;
  /** The per-run limit ended the run: the list may have more videos, which the next run takes. */
  more?: boolean;
  /** A live recording's end: why, and what of it is on disk when yt-dlp did not report a finished file. */
  live?: LiveResult;
};

/** `[download] … has already been recorded in the archive` — a saved video `--download-archive` skipped. */
const ARCHIVED_RE = /has already been recorded in the archive/;

/** A video no one can download: private, removed, members-only, blocked in this country. */
const GONE_RE =
  /private|video unavailable|no longer available|been removed|been deleted|been terminated|members[- ]only|join this channel|not available in your country|copyright/i;
/** …but not one that only failed for now: a site block (see `isSiteBlock`), or the connection. */
const FOR_NOW_RE = /try again later|timed? ?out|connection/i;

/**
 * How many of a playlist's videos failed because they are private or removed,
 * when that's every error in `failure`; undefined when any other error is
 * there. Downloading the playlist again won't bring those videos.
 */
export function unavailableVideos(failure: string): number | undefined {
  const errors = failure.split(/\r?\n/).filter((line) => /^ERROR:/.test(line.trim()));
  if (errors.length === 0) return undefined;
  const gone = (line: string) => GONE_RE.test(line) && !FOR_NOW_RE.test(line) && !isSiteBlock(line);
  return errors.every(gone) ? errors.length : undefined;
}

/** How much longer than a download ffmpeg's silent merge, conversion or cut may take. */
const POSTPROCESS_IDLE_SCALE = 10;

/** `[download] Destination: …` — the file yt-dlp is writing a stream to. */
const DESTINATION_RE = /^\[download\] Destination:\s*(.+)$/;
/** `[Merger] Merging formats into "…"` — the file the streams are being joined into. */
const MERGE_TARGET_RE = /^\[Merger\] Merging formats into "(.+)"$/;
/** `[info] Writing video thumbnail 37 to: …` — the cover image yt-dlp fetched to embed in the file. */
const THUMBNAIL_RE = /^\[info\] Writing video thumbnail .*? to:\s*(.+)$/;
/** `Deleting existing file …` — a file yt-dlp removed to write its own under that name (the cover, before it is fetched). */
const DELETED_RE = /^Deleting existing file\s+(.+)$/;
/** `[ThumbnailsConvertor] Converting thumbnail "…webp" to png` — the same image in a format the file can hold. */
const THUMBNAIL_CONVERT_RE = /^\[ThumbnailsConvertor\] Converting thumbnail "(.+)" to (\w+)$/;
/**
 * `[Metadata] Adding metadata to "…"`, `[EmbedThumbnail] ffmpeg: Adding thumbnail to "…"`: a step that rewrites a
 * whole file (through a `.temp` copy), so the file it names is complete, an extracted audio file included.
 */
const REWRITTEN_RE = /^\[(?:Metadata|EmbedThumbnail)\] (?:\w+: )?Adding (?:metadata|thumbnail) to "(.+)"$/;
/** A stream yt-dlp downloaded to merge or convert: `Title (id).f137.mp4`. Never the name of a finished file. */
const INTERMEDIATE_RE = /\.f[0-9A-Za-z_-]+\.[0-9A-Za-z]+$/;

/** A picture saved the way the Image filetype names it: `Title (id).webp`. */
const SAVED_IMAGE_RE = / \([^()]+\)\.(?:webp|jpe?g|png)$/i;
/** Most pictures of a folder that are kept safe during one download. */
const MAX_SHIELDED_IMAGES = 200;
/** A picture up to this size is kept as a copy of its own (a thumbnail is far smaller), and so many bytes of them in all. */
const MAX_COPIED_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_COPIED_IMAGES_BYTES = 100 * 1024 * 1024;

/** A path as yt-dlp prints it and as the folder lists it, to tell that they are one file. */
const samePath = (file: string) => path.normalize(file).normalize("NFC");

/**
 * Keep the pictures already saved in `folder` safe from a download that
 * embeds a cover: yt-dlp writes the cover it fetches beside the video as
 * `Title (id).webp` — the name a thumbnail saved with the Image filetype has —
 * deleting a file of that name first and its own when it is embedded. Which
 * name that will be isn't known before yt-dlp has read the video, so each
 * picture is kept under a second, hidden name, and deleting the first doesn't
 * lose it: a copy (a clone that takes no room, where the disk has them), or
 * for a file too large to be a thumbnail a hard link.
 *
 * The returned function ends that. Given the files yt-dlp said it deleted or
 * wrote in this run, it puts back those of them that are gone or are another
 * file now. Every other picture is left exactly as it is by then — edited,
 * replaced or deleted by someone else meanwhile — and only loses its second name.
 * `onShield` receives a copy of the pictures kept, so that end can also be
 * reached from another process (`restoreShieldedImages`) after a crash.
 */
export function shieldSavedImages(
  folder: string,
  onShield?: (kept: ShieldedImage[]) => void,
): (touched: Iterable<string>) => void {
  const kept: ShieldedImage[] = [];
  let names: string[] = [];
  let copied = 0;
  try {
    names = fs.readdirSync(folder).filter((name) => SAVED_IMAGE_RE.test(name) && !name.startsWith("."));
  } catch {
    /* not a folder that exists yet (a playlist's own): nothing saved in it */
  }
  for (const [n, name] of names.slice(0, MAX_SHIELDED_IMAGES).entries()) {
    const file = path.join(folder, name);
    const keep = path.join(folder, `.${randomUUID()}-${n}.keep`);
    try {
      const { size, mtimeMs } = fs.statSync(file);
      // A copy has its own content, which a hard link hasn't: ffmpeg converts a cover by writing over the file.
      if (size <= MAX_COPIED_IMAGE_BYTES && copied + size <= MAX_COPIED_IMAGES_BYTES) {
        fs.copyFileSync(file, keep, fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE);
        copied += size;
      } else {
        fs.linkSync(file, keep);
      }
      kept.push({ file, keep, size, mtimeMs });
    } catch {
      /* unreadable, or gone since it was listed: left as it is */
    }
  }
  if (onShield) {
    try {
      onShield(kept.map((image) => ({ ...image })));
    } catch {
      /* a listener that fails must not take the download down with it */
    }
  }
  return (touched) => restoreShieldedImages(kept, touched);
}

/**
 * End what `shieldSavedImages` started. `touched` are the files yt-dlp said it
 * deleted or wrote in the run: those of `kept` among them that are gone or are
 * another file now get the saved picture back, and every other picture only
 * loses its second name.
 */
export function restoreShieldedImages(kept: ShieldedImage[], touched: Iterable<string>): void {
  const byThisRun = new Set(Array.from(touched, samePath));
  for (const { file, keep, size, mtimeMs } of kept) {
    try {
      const now = byThisRun.has(samePath(file)) ? fs.statSync(file, { throwIfNoEntry: false }) : undefined;
      // yt-dlp took this name, and the file is gone or another one now: the saved picture takes it back.
      const taken = byThisRun.has(samePath(file)) && (!now || now.size !== size || now.mtimeMs !== mtimeMs);
      if (taken) fs.renameSync(keep, file);
      else fs.rmSync(keep, { force: true });
    } catch {
      /* the hidden name stays, and with it the picture */
    }
  }
}

/**
 * `destinations` without the finished videos in `saved` whose own name ends like a stream's (`Radio One.fm.mp4`): a stop
 * later in the list would take them for one and remove them.
 */
export function withoutSavedFiles(destinations: string[], saved: string[]): string[] {
  const finished = new Set(saved.filter((file) => INTERMEDIATE_RE.test(file)).map(samePath));
  return finished.size === 0 ? destinations : destinations.filter((file) => !finished.has(samePath(file)));
}

/**
 * After Stop, remove what yt-dlp leaves of the streams it was writing: the
 * `.part` file, its `.ytdl` resume note and any `.part-Frag…` pieces — and,
 * when Stop came during the merge, the downloaded streams themselves
 * (`….f137.mp4`, which only exist to be merged) and the half-written
 * `….temp.mp4` of each `mergeTargets` file. `extras` are files this run wrote
 * for the video it didn't finish — the cover image to embed, the caption track
 * to embed or convert — which yt-dlp would have removed or replaced itself.
 * Never a finished file.
 */
export function removePartialDownloads(
  destinations: string[],
  mergeTargets: string[] = [],
  extras: string[] = [],
): void {
  for (const extra of extras) {
    try {
      fs.rmSync(extra, { force: true });
    } catch {
      /* still locked or already gone */
    }
  }
  for (const target of mergeTargets) {
    const ext = path.extname(target);
    try {
      fs.rmSync(`${target.slice(0, target.length - ext.length)}.temp${ext}`, { force: true });
    } catch {
      /* still locked or already gone */
    }
  }
  for (const destination of destinations) {
    const leftovers = [`${destination}.part`, `${destination}.ytdl`];
    if (INTERMEDIATE_RE.test(destination)) leftovers.push(destination);
    const fragmentPrefix = `${path.basename(destination)}.part-Frag`;
    try {
      for (const name of fs.readdirSync(path.dirname(destination))) {
        if (name.startsWith(fragmentPrefix)) leftovers.push(path.join(path.dirname(destination), name));
      }
    } catch {
      /* the folder is gone — nothing left to clean */
    }
    for (const leftover of leftovers) {
      try {
        fs.rmSync(leftover, { force: true });
      } catch {
        /* still locked or already gone */
      }
    }
  }
  // A Video: File Name template's download is written in a cover folder of its own (`coverFolderArgs`): once its
  // leftovers are gone, so is that folder. It is found from the files, so a recovered run's cleanup finds it too.
  for (const folder of coverFoldersOf([...destinations, ...mergeTargets, ...extras])) removeEmptyFolders(folder);
}

/**
 * Undo a run from its recorded state: partial files, then shielded images, then the cover folder it names, which a
 * crashed run, a stopped paused one and a stop after a resume all leave. Only the folder the state names: a folder
 * the lists' paths are in may be the person's own download folder that happens to be named like one.
 */
export function cleanUpRun(state: CleanupState): void {
  removePartialDownloads(state.destinations, state.mergeTargets, [...state.extras, ...(state.parts ?? [])]);
  restoreShieldedImages(state.shield, state.touched);
  discardCoverFolderOf(state);
}

/**
 * Run yt-dlp for a media download. `onProgress` receives the download percentage
 * as yt-dlp reports it; `onEvent`, when given, receives every parsed progress,
 * stream and post-processing event (see `parseYtdlpLine`). Resolves with the
 * downloaded file path on a zero exit; rejects with the stderr text on a non-zero
 * exit, or with a watchdog error if yt-dlp stalls. Progress and the
 * `after_move:filepath` line are read from stdout.
 *
 * A playlist that saved some of its videos resolves too, with yt-dlp's errors
 * in `failure`: one private or deleted video is common, and the rest are there.
 * So does a link yt-dlp found to be a list although it wasn't asked for as one.
 *
 * `pauseSignal` ends the run as a stop does, but leaves the partial files (`.part`, `.ytdl`, fragments, streams
 * waiting for their merge) for the next run to go on from, puts the shielded pictures back, reports the partial files
 * as what is left to undo, and rejects with `PausedError`. A stop that comes as well is a stop.
 *
 * With `options.live` the stream is recorded instead: see `runLiveRecording`.
 */
export async function runVideoDownload(
  binaryPath: string,
  options: VideoDownloadArgs,
  onProgress: (percent: number) => void,
  onEvent?: (event: YtdlpEvent) => void,
): Promise<VideoDownloadResult> {
  if (options.loginIfRefused) {
    return orWithLogin(options, (cookiesFromBrowser) =>
      runVideoDownload(binaryPath, { ...options, cookiesFromBrowser, loginIfRefused: undefined }, onProgress, onEvent),
    );
  }
  if (options.live) return runLiveRecording(binaryPath, options, options.live, onEvent);
  let filePath = "";
  const files: string[] = [];
  let total: number | undefined;
  // A channel's tabs are lists of their own, each counted from 1: no one total then.
  let severalLists = false;
  let skippedLive = false;
  // yt-dlp counted the link's videos: a list, even one the form took for a single video.
  let listed = false;
  let alreadySaved = 0;
  // The line yt-dlp refused further downloads with (a playlist stops there; see `isSiteBlockError`).
  let blockedLine: string | undefined;
  const blockStop = new AbortController();
  let stderrBuffer = "";
  // A caption track is being written: its progress isn't the video's.
  let writingSubtitles = false;
  const destinations: string[] = [];
  const mergeTargets: string[] = [];
  // Cover images written to embed (only with `embedMetadata`): left behind when the run is stopped.
  const thumbnails: string[] = [];
  // Files yt-dlp deleted to write a cover under their name: with `thumbnails`, what this run took from the folder.
  const deleted: string[] = [];
  // Caption tracks written for the video being downloaded, to embed in it or convert to `.srt`
  // once it is there: left behind when the run is stopped before that.
  let captions: string[] = [];
  // ffmpeg prints nothing while it merges, converts or cuts, which on a long
  // video takes longer than the idle window allows a download to be silent.
  let postProcessing = false;
  // Files a step after the download rewrites, complete by then (`REWRITTEN_RE`): only for a cover folder's run.
  const rewrittenFiles: string[] = [];
  // Line-buffered (via onStdoutLine) so a tagged filepath split across two
  // stream chunks is still matched whole.
  const handleLine = (line: string) => {
    if (/does not pass filter \(!is_live\)/.test(line)) skippedLive = true;
    if (ARCHIVED_RE.test(line)) alreadySaved++;
    const destination = DESTINATION_RE.exec(line.trim());
    if (destination) {
      destinations.push(destination[1].trim());
      writingSubtitles = isSubtitleFile(destination[1].trim());
      // Not a stream of the video: the view would count it as one.
      if (writingSubtitles) {
        captions.push(destination[1].trim());
        return;
      }
    }
    const mergeTarget = MERGE_TARGET_RE.exec(line.trim());
    if (mergeTarget) mergeTargets.push(mergeTarget[1]);
    const rewritten = REWRITTEN_RE.exec(line.trim());
    if (rewritten && !rewrittenFiles.includes(rewritten[1])) rewrittenFiles.push(rewritten[1]);
    if (options.embedMetadata) {
      const thumbnail = THUMBNAIL_RE.exec(line.trim());
      if (thumbnail) thumbnails.push(thumbnail[1].trim());
      const gone = DELETED_RE.exec(line.trim());
      if (gone) deleted.push(gone[1].trim());
      const converted = THUMBNAIL_CONVERT_RE.exec(line.trim());
      if (converted) {
        const ext = path.extname(converted[1]);
        thumbnails.push(`${converted[1].slice(0, converted[1].length - ext.length)}.${converted[2]}`);
      }
    }
    const event = parseYtdlpLine(line);
    if (event) {
      if (writingSubtitles && event.type === "progress") return;
      if (event.type === "stream-skipped") writingSubtitles = false;
      if (event.type === "item") {
        listed = true;
        if (event.index === 1 && total !== undefined) severalLists = true;
        total = event.total;
      }
      if (event.type === "postprocess") postProcessing = true;
      else if (event.type === "progress" || event.type === "stream-start") postProcessing = false;
      if (event.type === "progress" && event.progress.percent !== undefined) onProgress(event.progress.percent);
      onEvent?.(event);
      return;
    }
    const tagged = FILEPATH_LINE_RE.exec(line.trim());
    if (tagged) {
      filePath = tagged[1].trim();
      files.push(filePath);
      options.onFileSaved?.(files.length, filePath);
      // This video is finished, and so are its captions: a playlist's next video starts its own.
      captions = [];
    }
  };
  // The pictures kept safe for this run (see `shieldSavedImages`), for `onCleanupState`.
  let shield: ShieldedImage[] = [];
  const args = buildVideoDownloadArgs(options);
  // The cover yt-dlp fetches to embed takes the name of a thumbnail saved earlier (see `shieldSavedImages`). Not with
  // a Video: File Name template: its cover is fetched into a folder of its own (see `coverFolderArgs`).
  const coverFolder = coverFolderOf(args);
  // What of the cover folder is a whole file once it exists under its name: a stream downloaded under its final name
  // (yt-dlp renames the `.part` only when it is complete) and a merge's result (written as `.temp` and renamed).
  // Not a stream waiting for its merge, nor a caption track. An audio conversion writes its file in place, so the
  // converted file is one of them only once a later step names it (`rewrittenFiles`): yt-dlp has deleted the stream
  // it was made from by then, and a cover that fails to embed would otherwise take the only copy with it.
  const finishedInFolder = () => {
    if (!coverFolder) return [];
    const inside = (file: string) => !path.relative(coverFolder.folder, path.resolve(file)).startsWith("..");
    const streams = destinations.filter((file) => !INTERMEDIATE_RE.test(file) && !isSubtitleFile(file));
    return [...new Set([...streams, ...mergeTargets, ...rewrittenFiles])].filter(inside);
  };
  const coverFolderState = () => (coverFolder ? { coverFolder: coverFolder.folder, finished: finishedInFolder() } : {});
  // Hands the listener what a stop would undo now, built from the same lists the stop path above uses.
  // Copies, so a state the listener keeps doesn't change under it.
  const reportCleanup = () => {
    if (!options.onCleanupState) return;
    try {
      options.onCleanupState({
        destinations: [...withoutSavedFiles(destinations, files)],
        mergeTargets: [...mergeTargets],
        extras: [...thumbnails, ...captions],
        touched: [...deleted, ...thumbnails],
        shield: shield.map((image) => ({ ...image })),
        ...coverFolderState(),
      });
    } catch {
      /* a listener that fails must not take the download down with it */
    }
  };
  // The lists only grow, except `captions`, which a finished video empties: their sizes tell a change. A finished video
  // counts when its name is one a stop would remove (see `withoutSavedFiles`).
  // A rewritten file counts only where it is reported (a cover folder's run): other runs report as they always did.
  const cleanupSizes = () =>
    `${withoutSavedFiles(destinations, files).length},${mergeTargets.length},${thumbnails.length},${deleted.length},` +
    `${captions.length}` +
    (coverFolder ? `,${rewrittenFiles.length}` : "");
  const onStdoutLine = options.onCleanupState
    ? (line: string) => {
        const before = cleanupSizes();
        handleLine(line);
        if (cleanupSizes() !== before) reportCleanup();
      }
    : handleLine;
  let result: RunResult;
  // Ended by its pause signal: its partial files are kept (see the catch below).
  let paused = false;
  const restoreImages =
    args.includes("--embed-thumbnail") && !coverFolder
      ? shieldSavedImages(path.dirname(options.outputTemplate).replace(/%%/g, "%"), (kept) => {
          if (kept.length === 0) return;
          shield = kept;
          reportCleanup();
        })
      : undefined;
  // Named before yt-dlp starts: a worker that dies, or a pause, before yt-dlp printed a path in the folder must still
  // leave a state that finds it.
  if (coverFolder) reportCleanup();
  try {
    result = await runWithWatchdog(binaryPath, args, {
      idleMs: options.idleMs ?? DEFAULT_IDLE_MS,
      // A clip is fetched and cut by ffmpeg in one go, without yt-dlp's progress
      // lines: the whole run gets the window a silent post-processing step has.
      idleScale: () => (postProcessing || options.clip ? POSTPROCESS_IDLE_SCALE : 1),
      env: { ...process.env, PYTHONUNBUFFERED: "1" },
      onStdoutLine,
      onSpawn: options.onSpawn,
      // A list the site has stopped serving: every video left would only fail, one request
      // each. A single video just fails with the error.
      onStderrChunk: (chunk) => {
        stderrBuffer += chunk;
        const lines = stderrBuffer.split(/\r?\n/);
        stderrBuffer = lines.pop() ?? "";
        if (!options.playlist && !listed) return;
        const blocked = lines.find(isSiteBlockError);
        if (blocked && !blockedLine) {
          blockedLine = blocked.trim();
          blockStop.abort();
        }
      },
      abortSignal: eitherSignal(options.abortSignal, options.pauseSignal, blockStop.signal),
    });
  } catch (error) {
    // A pause, and no stop with it: the streams yt-dlp was writing stay for the next run to go on from. The cover and
    // captions it wrote for the unfinished video go as for a stop (the next run fetches them again); a cover may have
    // taken a saved picture's name, which is put back below and must not be named as this run's afterwards. A site
    // that refused at the same moment ends the run as a block: that is what the queue must hear of.
    if (error instanceof AbortError && options.pauseSignal?.aborted && !options.abortSignal?.aborted && !blockedLine) {
      removePartialDownloads([], [], [...thumbnails, ...captions]);
      paused = true;
      throw new PausedError();
    }
    // The whole process tree has exited by now, so nothing holds the files open.
    if (error instanceof AbortError)
      removePartialDownloads(withoutSavedFiles(destinations, files), mergeTargets, [...thumbnails, ...captions]);
    // Stopped because the site refused, not by the person: say so, with what was saved.
    if (error instanceof AbortError && blockedLine && !options.abortSignal?.aborted) {
      if (files.length > 0 || alreadySaved > 0) {
        return {
          filePath,
          files,
          total: severalLists ? undefined : total,
          failure: blockedLine,
          alreadySaved: alreadySaved || undefined,
          blocked: true,
        };
      }
      throw new Error(blockedLine);
    }
    throw error;
  } finally {
    // Only what yt-dlp itself took: a picture someone else changed meanwhile is theirs.
    restoreImages?.([...deleted, ...thumbnails]);
    // The cover folder ends with the run, however it ended, but for a pause, which keeps its partial files there for
    // the next run: a failure or a stop would otherwise leave a whole video, or gigabytes of `.part`, out of sight in
    // it. A finished video in it goes to the download folder, as yt-dlp leaves one beside the others without it. No
    // path this run reports is in the folder: yt-dlp names a file only once it has moved it out.
    if (coverFolder && !paused) discardCoverFolder(coverFolder.folder, finishedInFolder(), coverFolder.home);
    // The run is over and its pictures are back: nothing is left to undo. A listener that kept the last state
    // and ran `cleanUpRun` on it would otherwise move a restored picture again or delete it. A paused run still
    // names its partial files, and the cover folder they are in, so that a stop of the paused download can remove them.
    if (options.onCleanupState) {
      try {
        options.onCleanupState(
          paused
            ? pausedCleanup({ ...emptyCleanup(), destinations, mergeTargets, ...coverFolderState() })
            : { destinations: [], mergeTargets: [], extras: [], touched: [], shield: [] },
        );
      } catch {
        /* a listener that fails must not take the download down with it */
      }
    }
  }
  const { code, stderr } = result;
  // Not when the list's other videos are there from an earlier run: that is "already downloaded".
  if (code === 0 && skippedLive && !filePath && alreadySaved === 0) throw new LiveStreamError();
  if (severalLists) total = undefined;
  if (code === 0) return { filePath, files, total, alreadySaved: alreadySaved || undefined };
  // The per-run limit was reached. Videos that failed on the way are still reported.
  const more = code === MAX_DOWNLOADS_EXIT && downloadCap(options) !== undefined;
  if (more && !/^ERROR:/m.test(stderr)) {
    return { filePath, files, total, alreadySaved: alreadySaved || undefined, more };
  }
  const failure = stderr.trim() || `yt-dlp exited with code ${code}`;
  if ((options.playlist || listed) && (files.length > 0 || alreadySaved > 0))
    return { filePath, files, total, failure, alreadySaved: alreadySaved || undefined, more: more || undefined };
  throw new Error(failure);
}

/**
 * Discard a recording: what a stopped download leaves (`removePartialDownloads`), and the recording's own files,
 * finished or not. Only for a cancel. A recording's names carry the time it started (`liveTemplateIn`), so no
 * other file has them.
 */
function discardRecording(destinations: string[], mergeTargets: string[], finished: string): void {
  removePartialDownloads(destinations, mergeTargets);
  for (const file of new Set([...destinations, ...mergeTargets, finished].filter(Boolean))) {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      /* still locked or already gone */
    }
  }
}

/**
 * How long a finish asked for before the recording's file was named waits for the tool to name one. Its line may
 * be on its way through the pipe; a tool still starting up is ended once this is over.
 */
export const FINISH_DRAIN_MS = 2_000;

/**
 * Record a live stream (`runVideoDownload` with `live`). It runs until the stream ends, `finishSignal` fires,
 * `live.maxSeconds` of content are recorded, the site refuses further requests, or the tool fails or falls
 * silent. All but the last two ask yt-dlp to finish (see `RunOptions.interruptSignal`), which closes the file
 * and merges a from-start recording's streams.
 *
 * Whatever ended it, the run resolves when anything of the recording is on disk: the file yt-dlp reported, or
 * the `.part` files it left (`live.leftovers`), with the tool's error in `failure` and the reason in
 * `live.endedBy`. It rejects when nothing is on disk, and with an `AbortError` on a cancel (`abortSignal`),
 * which deletes everything of the recording, or on a finish that came before anything was recorded (yt-dlp
 * takes Ctrl+C during a wait as "try now", so that one ends the tool at once).
 *
 * Nothing else here ever deletes a file, and the cleanup state it reports stays empty, so that no reader of
 * it (a stop, a crashed job's settle) deletes hours of recording as a download's leftovers.
 *
 * `recording` events carry what is recorded so far; `waiting` ones say yt-dlp waits for the stream to start,
 * during which the idle watchdog is off: yt-dlp's countdown is the only output, and a wait may be long.
 */
async function runLiveRecording(
  binaryPath: string,
  options: VideoDownloadArgs,
  live: LiveOptions,
  onEvent?: (event: YtdlpEvent) => void,
): Promise<VideoDownloadResult> {
  let filePath = "";
  const files: string[] = [];
  const destinations: string[] = [];
  const mergeTargets: string[] = [];
  const meter = new RecordingMeter();
  let waiting = false;
  // A merge after the stop: silent, and not to be cut short by the interrupt's grace.
  let postProcessing = false;
  // Why this side ended the recording; unset when the tool ended by itself.
  let stoppedFor: LiveEnd | undefined;
  let blockedLine: string | undefined;
  const interrupt = new AbortController();
  const endNow = new AbortController();
  const emit = (event: YtdlpEvent) => {
    try {
      onEvent?.(event);
    } catch {
      /* a listener that fails must not take the recording down with it */
    }
  };
  // A finish asked for before any file was named: yt-dlp may have named one in a line not read yet.
  let drain: ReturnType<typeof setTimeout> | undefined;
  const stopFor = (reason: LiveEnd) => {
    if (stoppedFor) return;
    stoppedFor = reason;
    if (destinations.length > 0) interrupt.abort();
    // Nothing is being written while yt-dlp waits for the stream, so nothing to finish: a finish ends the tool at
    // once (a SIGINT during a wait would make yt-dlp look again). Otherwise the tool's output is given a moment:
    // a file named in it is finished as any other, and without one the tool is ended (whatever it did name by then
    // is kept, see below). A refusal ends the tool by itself, with the error the run fails with.
    else if (reason === "finish" && waiting) endNow.abort();
    else if (reason === "finish") {
      drain = setTimeout(() => (destinations.length > 0 ? interrupt.abort() : endNow.abort()), FINISH_DRAIN_MS);
    }
  };
  const reportFiles = () => {
    try {
      options.onRecordingFiles?.([...recordingFiles(destinations), ...mergeTargets]);
    } catch {
      /* a listener that fails must not take the recording down with it */
    }
  };
  const recorded = () => {
    const reading = meter.reading();
    emit({ type: "recording", ...reading });
    if (live.maxSeconds !== undefined && (reading.seconds ?? 0) >= live.maxSeconds) stopFor("cap");
  };
  const onStdoutLine = (line: string) => {
    const wait = parseWaitLine(line);
    if (wait) {
      waiting = wait.kind !== "ended";
      if (wait.kind === "wait") emit({ type: "waiting", startsAt: wait.startsAt });
      return;
    }
    const fragments = parseLiveProgress(line);
    if (fragments) {
      waiting = false;
      meter.fragments(fragments);
      recorded();
      return;
    }
    const destination = DESTINATION_RE.exec(line.trim());
    if (destination) {
      waiting = false;
      destinations.push(live.segmentSeconds ? options.outputTemplate : destination[1].trim());
      reportFiles();
      // A finish was waiting for this file to be named: it can ask the tool to finish now.
      if (drain) {
        clearTimeout(drain);
        drain = undefined;
        interrupt.abort();
      }
    }
    const mergeTarget = MERGE_TARGET_RE.exec(line.trim());
    if (mergeTarget && !live.segmentSeconds) {
      mergeTargets.push(mergeTarget[1]);
      // The merge then deletes the streams: from then on the merged file is the recording.
      reportFiles();
    }
    const event = parseYtdlpLine(line);
    if (event) {
      if (event.type === "postprocess") postProcessing = true;
      // A recording has no percentage to show; its progress is the `recording` event.
      if (event.type !== "progress") emit(event);
      return;
    }
    const tagged = FILEPATH_LINE_RE.exec(line.trim());
    if (tagged) {
      filePath = live.segmentSeconds ? options.outputTemplate : tagged[1].trim();
      files.push(filePath);
      if (!live.segmentSeconds) options.onFileSaved?.(files.length, filePath);
    }
  };
  let stderrBuffer = "";
  const onStderrChunk = (chunk: string) => {
    stderrBuffer += chunk;
    // ffmpeg ends its statistics with a carriage return.
    const lines = stderrBuffer.split(/\r\n|\r|\n/);
    stderrBuffer = lines.pop() ?? "";
    for (const line of lines) {
      const stats = parseFfmpegStats(line);
      if (stats) {
        waiting = false;
        meter.ffmpeg(stats);
        recorded();
      } else if (isSiteBlockError(line)) {
        // Asking again would only deepen the block: keep what there is.
        blockedLine ??= line.trim();
        stopFor("blocked");
      }
    }
  };
  const onFinish = () => stopFor("finish");
  if (options.finishSignal?.aborted) onFinish();
  else options.finishSignal?.addEventListener("abort", onFinish, { once: true });

  let result: RunResult | undefined;
  let runError: Error | undefined;
  try {
    result = await runWithWatchdog(binaryPath, buildVideoDownloadArgs(options), {
      cwd: live.segmentSeconds ? path.dirname(options.outputTemplate) : undefined,
      idleMs: options.idleMs ?? DEFAULT_IDLE_MS,
      // Infinity is capped to the longest timer there is: no watchdog while waiting.
      idleScale: () => (waiting ? Infinity : postProcessing ? POSTPROCESS_IDLE_SCALE : 1),
      env: { ...process.env, PYTHONUNBUFFERED: "1" },
      onStdoutLine,
      onStderrChunk,
      onSpawn: options.onSpawn,
      interruptSignal: interrupt.signal,
      finishing: () => postProcessing,
      abortSignal: options.abortSignal ? AbortSignal.any([options.abortSignal, endNow.signal]) : endNow.signal,
    });
  } catch (error) {
    // A finish that ended the tool before a file was seen, which the tool's last output named after all (every
    // line is read before the run settles): that file is the recording, ended as a hard stop ends one, and kept.
    const kept =
      error instanceof AbortError &&
      !options.abortSignal?.aborted &&
      stoppedFor === "finish" &&
      liveLeftovers([...destinations, ...mergeTargets], "").length + (filePath && fs.existsSync(filePath) ? 1 : 0) > 0;
    if (error instanceof AbortError && !kept) {
      // A cancel, or a finish before anything was recorded: nothing of it is kept.
      discardRecording(destinations, mergeTargets, filePath);
      throw error;
    }
    // The idle watchdog, or a tool that never started.
    if (!kept) runError = error instanceof Error ? error : new Error(String(error));
  } finally {
    if (drain) clearTimeout(drain);
    options.finishSignal?.removeEventListener("abort", onFinish);
    if (options.onCleanupState) {
      try {
        options.onCleanupState(emptyCleanup());
      } catch {
        /* a listener that fails must not take the recording down with it */
      }
    }
  }
  if (stderrBuffer) onStderrChunk("\n");
  const code = result?.code;
  const stderr = result?.stderr.trim() ?? "";
  const hasFile = filePath !== "" && fs.existsSync(filePath);
  const leftovers = liveLeftovers([...destinations, ...mergeTargets], hasFile ? filePath : "");
  const { seconds, bytes } = meter.reading();
  const atLimit =
    live.segmentSeconds && live.maxSeconds !== undefined && seconds !== undefined && seconds >= live.maxSeconds - 1;
  const endedBy: LiveEnd = stoppedFor ?? (runError ? "idle" : code !== 0 ? "error" : atLimit ? "cap" : "ended");
  // The tool's own error, when there is one: an interrupted tool that had to be ended has none to tell.
  const toolError = code !== 0 && (stoppedFor === undefined || /^ERROR:/m.test(stderr)) ? stderr : undefined;
  // What the tool said is kept in the job's result and shown in the history and a notification, so it goes through
  // `liveToolError`: ffmpeg's statistics and chatter, and the stream's address (the person's IP, a signature), stay out.
  const failure =
    runError?.message ??
    (blockedLine !== undefined ? (liveToolError(blockedLine) ?? blockedLine) : undefined) ??
    (toolError !== undefined ? liveToolError(toolError) || `yt-dlp exited with code ${code}` : undefined);
  if (!hasFile && leftovers.length === 0) {
    if (runError) throw runError;
    throw new Error(failure ?? (liveToolError(stderr) || "yt-dlp recorded nothing."));
  }
  return {
    filePath: hasFile ? filePath : "",
    files: hasFile ? files : [],
    failure,
    live: { endedBy, leftovers, seconds, bytes },
  };
}

export type ThumbnailDownloadArgs = {
  url: string;
  outputTemplate: string;
  /** yt-dlp's JS runtime, when installed: YouTube's extractor wants one. */
  denoPath?: string;
  /** Idle-watchdog window in ms. Defaults to DEFAULT_IDLE_MS if omitted. */
  idleMs?: number;
  /** Aborting cancels the download mid-flight. */
  abortSignal?: AbortSignal;
  /** A browser spec whose logins yt-dlp uses. */
  cookiesFromBrowser?: string;
  /** The browser whose login is used once the site has refused a guest (see `orWithLogin`). */
  loginIfRefused?: string;
  forceIpv4?: boolean;
  /** Called once with the tool's pid right after it is spawned, so the worker can end it later. */
  onSpawn?: (pid: number) => void;
  /** Let yt-dlp read its configuration file (see `ytDlpLead`). */
  useConfig?: boolean;
};

/** Build yt-dlp CLI args to fetch only a URL's thumbnail image; the video itself is skipped. */
export function buildThumbnailArgs(a: ThumbnailDownloadArgs): string[] {
  return [
    ...ytDlpLead(a.useConfig),
    "--write-thumbnail",
    "--skip-download",
    "--no-playlist",
    // A playlist or channel link: the first video's image, as the form says, not one for
    // every video — and not the playlist's own picture beside it (an empty template writes none).
    "--playlist-items",
    "1",
    "-o",
    "pl_thumbnail:",
    ...cookieArgs(a.cookiesFromBrowser),
    ...(a.forceIpv4 ? ["--force-ipv4"] : []),
    ...(a.denoPath ? ["--js-runtimes", `deno:${a.denoPath}`] : []),
    "-o",
    a.outputTemplate,
    ytdlpTarget(a.url, a.cookiesFromBrowser),
  ];
}

export type ThumbnailResult = { filePath: string };

/**
 * Run yt-dlp to save only a URL's thumbnail. Resolves with the saved image path,
 * parsed from yt-dlp's "Writing ... thumbnail ... to:" stdout line, on a zero exit;
 * rejects with the stderr text on a non-zero exit. If the path line is not matched
 * the promise still resolves, with an empty `filePath`.
 */
export async function runThumbnailDownload(
  binaryPath: string,
  options: ThumbnailDownloadArgs,
): Promise<ThumbnailResult> {
  if (options.loginIfRefused) {
    return orWithLogin(options, (cookiesFromBrowser) =>
      runThumbnailDownload(binaryPath, { ...options, cookiesFromBrowser, loginIfRefused: undefined }),
    );
  }
  let filePath = "";
  const handleLine = (line: string) => {
    const match = /Writing .*?thumbnail.*? to:\s*(.+)$/.exec(line.trim());
    if (match) filePath = match[1].trim();
  };
  const { code, stderr } = await runWithWatchdog(binaryPath, buildThumbnailArgs(options), {
    idleMs: options.idleMs ?? DEFAULT_IDLE_MS,
    env: { ...process.env, PYTHONUNBUFFERED: "1" },
    onStdoutLine: handleLine,
    abortSignal: options.abortSignal,
    onSpawn: options.onSpawn,
  });
  if (code === 0) return { filePath };
  throw new Error(stderr.trim() || `yt-dlp exited with code ${code}`);
}
