import {
  Clipboard,
  LaunchType,
  getPreferenceValues,
  launchCommand,
  open,
  showHUD,
  showInFinder,
  Toast,
} from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";
import { formatDuration, intervalToDuration } from "date-fns";
import { Format, Video } from "./types.js";
import { existsSync } from "fs";
import { execSync } from "child_process";
import { homedir } from "os";
import { stripVTControlCharacters } from "util";
import { delimiter, dirname } from "path";
import { isOutdatedYtdlpError } from "./lib/doctor.js";
import { isVideoLink } from "./lib/tool-url.js";
import { AUDIO_EXTENSIONS } from "./lib/thumbnail-files.js";
import { configArgs } from "./lib/ytdlp-config.js";
import { codecName } from "./lib/codec-names.js";
import {
  fetchPageHtml,
  isNoVideoOnPage,
  MAX_PAGE_BYTES,
  parseDumpedPage,
  type VideoInfoSources,
} from "./lib/embedded-video.js";
import { execa } from "execa";

export const isWindows = process.platform === "win32";
export const isMac = process.platform === "darwin";

export async function launchVideoDownloaderCommand(
  name: "index" | "download-batch" | "downloads",
  context?: { url: string } | { batchId: string },
): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, {
      title: "Could Not Open Command",
      primaryAction: copyToClipboardAction("Copy Error", error instanceof Error ? error.message : String(error)),
    });
  }
}

const NS_EVENT_MODIFIER_FLAG_OPTION = 1 << 19;

// A widget isn't told how it was clicked, so this asks macOS whether Option is
// down. It answers in well under the time a key is held for a click.
async function isOptionKeyDown(): Promise<boolean> {
  if (!isMac) return false;
  try {
    const flags = await runAppleScript('ObjC.import("AppKit"); Number($.NSEvent.modifierFlags)', {
      language: "JavaScript",
      timeout: 1000,
    });
    return (Number(flags) & NS_EVENT_MODIFIER_FLAG_OPTION) !== 0;
  } catch {
    return false;
  }
}

// Opens a finished download's file from a widget, or shows it in Finder on an
// Option-click. The card can be older than a move or a delete; Download History
// then says what happened to the file.
export async function openDownloadedFile(file: string): Promise<void> {
  if (!existsSync(file)) await launchVideoDownloaderCommand("downloads");
  else if (await isOptionKeyDown()) await showInFinder(file);
  else await open(file);
}

// A downloaded file path is reported by yt-dlp's `--print after_move:filepath`
// on stdout. Detect it cross-platform: an absolute POSIX path on macOS/Linux,
// or a drive-letter path (e.g. C:\...) on Windows.
export function looksLikeFilePath(line: string): boolean {
  return isWindows ? /^[a-zA-Z]:\\/.test(line) : line.startsWith("/");
}

// Whether a URL points at (or into) a playlist. YouTube and most sites carry a
// `list=` query param on playlist/“watch in playlist” URLs. Download Video then
// offers Choose Videos….
export function hasPlaylist(url: string): boolean {
  try {
    return new URL(url).searchParams.has("list");
  } catch {
    // Not a fully-qualified URL (validator allows protocol-less input) — fall
    // back to a substring check on the query portion.
    return /[?&]list=/.test(url);
  }
}

// A playlist's own page, with no video picked in it, so Download Video has no
// single video to look up. Only the singular /playlist: a channel's tabs, such as
// /@name/playlists, list whole playlists. A link may be typed without its https://.
export function isPlaylistPage(link: string): boolean {
  if (!isValidUrl(link)) return false;
  const text = URL.canParse(link) ? link : `https://${link}`;
  if (!URL.canParse(text)) return false;
  const url = new URL(text);
  // v= is YouTube's: a video picked inside the playlist.
  return /\/playlist(?:\/|$)/i.test(url.pathname) && !url.searchParams.has("v");
}

// Pull the raw yt-dlp output from an error. execa puts the command line in
// `error.message`/`shortMessage` (noise we don't want to show) and the actual
// yt-dlp output in `error.stderr` — prefer that.
function getYtdlpStderr(error: unknown): string {
  if (error && typeof error === "object" && "stderr" in error && typeof error.stderr === "string") {
    return error.stderr;
  }
  return error instanceof Error ? error.message : String(error);
}

export type FriendlyError = {
  title: string;
  message: string;
  // Whether retrying the same URL could plausibly help. Transient failures
  // (rate limits, network) are retryable; "unsupported site" / "unavailable"
  // are not, so the UI can hide a misleading "Try Again".
  retryable: boolean;
  // A newer yt-dlp is the likely fix, so the UI should lead with Update Libraries.
  needsUpdate?: boolean;
};

// Display names for the "Use Cookies from Browser" values, as the preference lists them.
const BROWSER_NAMES: Record<string, string> = {
  safari: "Safari",
  chrome: "Chrome",
  brave: "Brave",
  edge: "Microsoft Edge",
  firefox: "Firefox",
  opera: "Opera",
  vivaldi: "Vivaldi",
};

function signInMessage(cookieBrowser: string | undefined): string {
  const browser =
    cookieBrowser && cookieBrowser !== "none" ? (BROWSER_NAMES[cookieBrowser] ?? cookieBrowser) : undefined;
  // The cookies already went out, so "sign in" would be wrong advice for
  // someone who is signed in; a site change yt-dlp hasn't caught up with is
  // the likelier cause.
  return browser
    ? `${browser}’s cookies were sent and the download still failed. Try Update Libraries.`
    : "Sign in to this site in your browser, then choose that browser in the “Use Cookies from Browser” preference.";
}

// Turn a raw yt-dlp/execa failure into a human-readable title + message and a
// retryable flag, instead of dumping the full `execa` command line at the user.
export function describeYtdlpError(
  error: unknown,
  cookieBrowser: string | undefined = cookiesFromBrowser,
): FriendlyError {
  const stderr = getYtdlpStderr(error);
  // yt-dlp prints the real cause on a line starting with "ERROR:"; surface that
  // rather than the "Command failed with exit code 1: /opt/homebrew/bin/…" line.
  const errorLine =
    stderr
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l.startsWith("ERROR:"))
      // "ERROR: [youtube] <video id>: <message>": the extractor tag and video ID
      // mean nothing to a user, so keep only the message.
      ?.replace(/^ERROR:\s*(\[[^\]]+\]\s*([\w-]+:\s)?)?/, "") ?? stderr.trim();

  const lower = errorLine.toLowerCase();

  // When YouTube changes its player, an outdated yt-dlp (or one with no
  // JavaScript runtime) drops every format, and the ERROR line ("Requested
  // format is not available") reads like a problem with the video. The WARNING
  // lines before it name the cause. Only a no-formats ERROR qualifies, so this
  // never hides the categories below.
  if (isOutdatedYtdlpError(stderr)) {
    return {
      title: "yt-dlp Needs an Update",
      message:
        "yt-dlp couldn't read this video's formats. Updating it usually fixes this, and Update Libraries also checks the rest of your setup.",
      retryable: true,
      needsUpdate: true,
    };
  }

  // yt-dlp ends a failed connection (DNS, refused, timed out, certificate, cut
  // off) with the error's type. An answer from the site, such as a 403, ends in
  // "<HTTPError 403: …>".
  // This comes before the word checks below, which a host name or a memory
  // address in the message can match.
  if (/\(caused by (?:(?:Transport|Proxy|SSL|CertificateVerify)Error\(|<IncompleteRead:)/.test(errorLine)) {
    return {
      title: "Couldn't Reach the Site",
      message: "The connection failed. Check your network, or try again later.",
      retryable: true,
    };
  }
  if (lower.includes("is not a valid url")) {
    return {
      title: "Not a Video Link",
      message: "Paste the link to a video page, starting with https://.",
      retryable: false,
    };
  }
  // yt-dlp read the page with its generic extractor and found no video, and
  // none of the streams embedded in the page worked either (see loadVideoInfo).
  // yt-dlp says "Unsupported URL" for most such pages, which reads as a
  // problem with the site rather than with the page.
  if (isNoVideoOnPage(stderr)) {
    return {
      title: "No Video Found",
      message: "Video Downloader couldn't find a video it can download on this page.",
      retryable: false,
    };
  }
  if (lower.includes("unsupported url")) {
    return {
      title: "Unsupported Site",
      message: "This URL isn't from a site Video Downloader can download from. Check the supported sites list.",
      retryable: false,
    };
  }
  if (lower.includes("unable to download") && lower.includes("404")) {
    return { title: "Video Not Found", message: "This video doesn't exist or has been removed.", retryable: false };
  }
  // YouTube's bot check reads "Sign in to confirm you're not a bot" and yt-dlp
  // adds its cookie advice, but this is a block on requests, not a sign-in
  // wall: signing in doesn't lift it. It comes before the sign-in words below.
  if (/confirm you['’]?re not a bot/.test(lower)) {
    return {
      title: "YouTube Is Blocking Downloads",
      message: "YouTube is refusing downloads from this Mac for now. Try again later.",
      retryable: true,
    };
  }
  // yt-dlp emits "members only" (with a space, e.g. "Premium members only",
  // "Channel members only"), not "members-only"; also covers private videos,
  // login prompts, and channel-membership gates.
  if (
    lower.includes("private") ||
    lower.includes("members only") ||
    lower.includes("sign in") ||
    lower.includes("login required") ||
    // Vimeo: "The web client only works when logged-in."
    lower.includes("logged-in") ||
    // Instagram stories: "You need to log in to access this content."
    lower.includes("log in") ||
    // yt-dlp's raise_login_required ends every message it builds with a
    // pointer to its cookies FAQ, whatever the site calls the restriction.
    lower.includes("how-do-i-pass-cookies") ||
    lower.includes("join this channel")
  ) {
    // yt-dlp 2026.12.12 reports every failed Instagram story lookup as a
    // missing sign-in, even with a live session (yt-dlp issue #17755).
    if (/^ERROR:\s*\[instagram:story\]/m.test(stderr)) {
      return {
        title: "Can't Download Instagram Stories",
        message: "yt-dlp can't read Instagram stories right now.",
        retryable: false,
      };
    }
    return { title: "Video Requires Sign-In", message: signInMessage(cookieBrowser), retryable: false };
  }
  if (lower.includes("unavailable") || lower.includes("removed") || lower.includes("deleted")) {
    return { title: "Video Unavailable", message: "This video is no longer available.", retryable: false };
  }
  // Match real rate-limiting messages with a word boundary so "bitrate",
  // "framerate", "sample rate", etc. don't get misclassified as transient.
  // YouTube's rate limit reads "This content isn't available, try again later".
  if (
    lower.includes("bad guest token") ||
    /\brate[ -]?limit/.test(lower) ||
    /http error 429|\b429 too many requests/.test(lower) ||
    /isn['’]?t available, try again later/.test(lower)
  ) {
    return {
      title: "Temporary Rate Limit",
      message: "The site is rate-limiting requests. Try again, or set the “Use Cookies from Browser” preference.",
      retryable: true,
    };
  }

  // Unknown failure: show the cleaned error line and allow a retry.
  return { title: UNKNOWN_FAILURE, message: errorLine || "yt-dlp could not read this URL.", retryable: true };
}

export const UNKNOWN_FAILURE = "Couldn't Load Video";

// yt-dlp's last ERROR line when it reports the site: an extractor's
// "[site] id: ..." or the downloader's HTTP status. Any other ERROR line, a
// local file error among them, can carry the output file name, whose words
// would otherwise read as a cause.
function siteErrorLine(logs: string): string | undefined {
  const last = logs.match(/^ERROR:.*$/gm)?.at(-1);
  const isSite =
    last &&
    (/^ERROR: \[[^\]\s]+\] /.test(last) || /^ERROR: unable to download video data: HTTP Error \d{3}\b/i.test(last));
  return isSite ? last : undefined;
}

// A failed download's toast: the plain message for a cause yt-dlp reported for
// the site, else the runner's own text. A stall or a cancel is the runner's
// call, whatever the logs say.
export function downloadFailure(
  logs: string,
  runnerMessage: string,
  code: string | undefined,
  cookieBrowser: string | undefined = cookiesFromBrowser,
): { title: string; message: string; needsUpdate?: boolean } {
  const fallback = { title: "Download Failed", message: runnerMessage };
  if (code === "stalled" || code === "cancelled") return fallback;
  // A yt-dlp config can turn color on; the escape codes come before "ERROR:".
  const plain = stripVTControlCharacters(logs);
  const line = siteErrorLine(plain);
  if (!line) return fallback;
  // The update check also reads yt-dlp's warnings, such as a failed YouTube
  // challenge before the error.
  const update = describeYtdlpError({ stderr: plain }, cookieBrowser);
  if (update.needsUpdate) return { title: update.title, message: update.message, needsUpdate: true };
  const friendly = describeYtdlpError({ stderr: line }, cookieBrowser);
  return friendly.title === UNKNOWN_FAILURE ? fallback : { title: friendly.title, message: friendly.message };
}

// Standard "copy to clipboard" toast action, shared so the shortcut, HUD, and
// wording stay consistent across the failure/success toasts.
export function copyToClipboardAction(title: string, text: string, hud = "Copied to Clipboard"): Toast.ActionOptions {
  return {
    title,
    shortcut: { modifiers: ["cmd", "shift"], key: "c" },
    onAction: () => {
      Clipboard.copy(text);
      showHUD(hud);
    },
  };
}

// Ends a progress toast in place. A new toast can be covered by the old one's last
// progress update, on Raycast versions that apply it late.
export function failToast(toast: Toast, options: Omit<Toast.Options, "style">): void {
  const { title, message, primaryAction, secondaryAction } = options;
  Object.assign(toast, { style: Toast.Style.Failure, title, message, primaryAction, secondaryAction });
}

function sanitizeWindowsPath(path: string): string {
  return path.replace(/\r/g, "").replace(/\n/g, "").trim();
}

export const {
  downloadPath: downloadPathPreference,
  homebrewPath,
  autoLoadUrlFromClipboard,
  autoLoadUrlFromSelectedText,
  enableBrowserExtensionSupport,
  forceIpv4,
  useYtdlpConfig,
  cookiesFromBrowser,
  firefoxContainer,
  ytdlPath: ytdlPathPreference,
  ffmpegPath: ffmpegPathPreference,
  ffprobePath: ffprobePathPreference,
  fastRemux = true,
} = getPreferenceValues<ExtensionPreferences>();

// The directory preference can hold a literal "~/..." path (its default is
// "~/Downloads"). yt-dlp expands "~" itself, but Node's fs APIs don't, so
// using the raw value with fs.mkdirSync fails with
// ENOENT: no such file or directory, mkdir '~/Downloads/...'.
export const downloadPath = downloadPathPreference.replace(/^~(?=$|[/\\])/, homedir());

export async function getWingetPath() {
  try {
    const wingetPath = sanitizeWindowsPath(execSync("where winget").toString().trim());
    return wingetPath.split("\n")[0];
  } catch {
    throw new Error("Winget not found. Please ensure winget is installed and available in your PATH.");
  }
}

export const getytdlPath = () => {
  const cleanedYtdlPath = isWindows ? sanitizeWindowsPath(ytdlPathPreference || "") : ytdlPathPreference;
  if (cleanedYtdlPath && existsSync(cleanedYtdlPath)) return cleanedYtdlPath;

  try {
    const defaultPath = isMac
      ? "/opt/homebrew/bin/yt-dlp"
      : isWindows
        ? sanitizeWindowsPath(execSync("where yt-dlp").toString().trim().split("\n")[0])
        : "/usr/bin/yt-dlp";

    return defaultPath;
  } catch {
    return "";
  }
};

// Raycast launches commands with a minimal PATH, so yt-dlp can't find the
// JavaScript runtime (deno) it needs for YouTube, and silently falls back to
// fewer formats. Homebrew installs deno next to yt-dlp, so put yt-dlp's own
// directory on the PATH it sees.
export const getYtdlpEnv = (ytdlPath: string) => ({
  ...process.env,
  PYTHONUNBUFFERED: "1",
  PATH: [dirname(ytdlPath), process.env.PATH].filter(Boolean).join(delimiter),
});

export const getffmpegPath = () => {
  const cleanedFfmpegPath = isWindows ? sanitizeWindowsPath(ffmpegPathPreference || "") : ffmpegPathPreference;
  if (cleanedFfmpegPath && existsSync(cleanedFfmpegPath)) return cleanedFfmpegPath;

  try {
    const defaultPath = isMac
      ? "/opt/homebrew/bin/ffmpeg"
      : isWindows
        ? sanitizeWindowsPath(execSync("where ffmpeg").toString().trim().split("\n")[0])
        : "/usr/bin/ffmpeg";

    return defaultPath;
  } catch {
    return "";
  }
};

export const getffprobePath = () => {
  const cleanedFfprobePath = isWindows ? sanitizeWindowsPath(ffprobePathPreference || "") : ffprobePathPreference;

  if (cleanedFfprobePath && existsSync(cleanedFfprobePath)) return cleanedFfprobePath;

  try {
    const defaultPath = isMac
      ? "/opt/homebrew/bin/ffprobe"
      : isWindows
        ? sanitizeWindowsPath(execSync("where ffprobe").toString().trim().split("\n")[0])
        : "/usr/bin/ffprobe";
    return defaultPath;
  } catch {
    return "";
  }
};

export type DownloadOptions = {
  url: string;
  format: string;
  copyToClipboard: boolean;
  startTime?: string;
  endTime?: string;
};

// Shared yt-dlp arguments applied to every invocation (metadata, download,
// transcript). Centralizes the network/extractor resilience flags so they stay
// consistent across call sites.
//
// Why these flags:
// - X/Twitter rate-limits anonymous "guest token" access, surfacing as
//   "Bad guest token". `--cookies-from-browser` makes yt-dlp use the user's
//   logged-in session instead, which is the durable fix. (Opt-in preference.)
// - `--extractor-retries` retries known extractor errors. Gated behind
//   `throttle` so a genuinely-failing *download* doesn't retry the extractor
//   three times before reporting failure (the interactive download already has
//   a manual "Try Again"); metadata lookups keep the retries.
// - `--sleep-requests` spaces out *API* requests to avoid tripping rate limits.
//   Also gated behind `throttle`: it must NOT be applied to downloads, where it
//   would sleep before every media segment (e.g. +1s × hundreds of HLS
//   segments). Use `throttle: true` only for extractor/metadata calls, where
//   the retries and throttling actually help.
// - `--ignore-config`, plus the user's own config file if they opt in: the extension depends on its own
//   file names, folders, subtitle and progress options, and a config file can
//   change any of them without the user seeing why.
export function getCommonArgs({ throttle = false }: { throttle?: boolean } = {}): string[] {
  const args: string[] = [];

  args.push(...configArgs(useYtdlpConfig));

  if (forceIpv4) args.push("--force-ipv4");
  if (cookiesFromBrowser && cookiesFromBrowser !== "none") {
    const container = cookiesFromBrowser === "firefox" ? firefoxContainer?.trim() : undefined;
    args.push("--cookies-from-browser", container ? `firefox::${container}` : cookiesFromBrowser);
  }
  if (throttle) {
    args.push("--extractor-retries", "3");
    args.push("--sleep-requests", "1");
  }

  return args;
}

export function formatHHMM(seconds: number) {
  const duration = intervalToDuration({ start: 0, end: seconds * 1000 });

  return formatDuration(duration, {
    format: duration.hours && duration.hours > 0 ? ["hours", "minutes", "seconds"] : ["minutes", "seconds"],
    zero: true,
    delimiter: ":",
    locale: {
      formatDistance: (_token, count) => String(count).padStart(2, "0"),
    },
  });
}

export function parseHHMM(input: string) {
  const parts = input.split(":");
  if (parts.length === 2) {
    const [minutes, seconds] = parts;
    return parseInt(minutes) * 60 + parseInt(seconds);
  } else if (parts.length === 3) {
    const [hours, minutes, seconds] = parts;
    return parseInt(hours) * 60 * 60 + parseInt(minutes) * 60 + parseInt(seconds);
  }
  throw new Error("Invalid input");
}

export function isValidHHMM(input: string) {
  try {
    if (input) {
      parseHHMM(input);
    }
    return true;
  } catch {
    return false;
  }
}

// Unlisted Vimeo share links (vimeo.com/<id>/<hash>) make yt-dlp use Vimeo's web
// client, which fails with "The web client only works when logged-in". The same
// video is public through the player URL with the hash passed as `h`.
export function normalizeVideoUrl(url: string): string {
  const match = /^(?:https?:\/\/)?(?:www\.)?vimeo\.com\/(\d+)\/([0-9a-f]+)(?:[/?#]|$)/i.exec(url.trim());
  return match ? `https://player.vimeo.com/video/${match[1]}?h=${match[2]}` : url;
}

// yt-dlp sets `live_status` to null when the extractor can't tell (e.g. Vimeo),
// so only reject streams that are actually live or scheduled.
export function isLiveStream(video: { live_status?: string | null }): boolean {
  return video.live_status === "is_live" || video.live_status === "is_upcoming";
}

// Harmless yt-dlp warnings that would only confuse users in the form.
export function isNoisyWarning(line: string): boolean {
  // Vimeo's DASH manifest isn't XML; yt-dlp falls back to HLS and downloads fine.
  return /Failed to parse XML/.test(line);
}

export function isValidUrl(url: string) {
  return isVideoLink(url);
}

export function formatTbr(tbr: number | null) {
  if (!tbr) return "";
  return `${Math.floor(tbr)} kbps`;
}

export function formatFilesize(filesize?: number, filesizeApprox?: number) {
  const size = filesize || filesizeApprox;
  if (!size) return "";

  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 ** 2) {
    return `${(size / 1024).toFixed(2)} KiB`;
  }
  if (size < 1024 ** 3) {
    return `${(size / 1024 ** 2).toFixed(2)} MiB`;
  }
  return `${(size / 1024 ** 3).toFixed(2)} GiB`;
}

// Whether each stream's codec is named. Unnamed covers both "none" (no such
// stream) and unknown (yt-dlp couldn't tell); see codecState for the difference.
const hasCodec = ({ vcodec, acodec }: Format) => {
  return {
    hasVcodec: codecState(vcodec) === "named",
    hasAcodec: codecState(acodec) === "named",
  };
};

// yt-dlp writes "none" for a stream a format lacks and leaves the codec unset
// when it can't name it, so unset means unknown, not absent.
const codecState = (codec?: string | null) => (codec === "none" ? "none" : codec ? "named" : "unknown");

// Whether a format is video or audio, or undefined for one with neither
// (storyboards). With both codecs unknown, yt-dlp's DASH parser still notes the
// stream type; failing that, an audio file extension decides.
export const formatKind = (format: Format): "video" | "audio" | undefined => {
  const video = codecState(format.vcodec);
  const audio = codecState(format.acodec);
  if (video === "named") return "video";
  if (video === "none") return audio === "none" ? undefined : "audio";
  if (audio === "named") return "audio";
  if (audio === "none") return "video";
  const dashType = /\bDASH (audio|video)\b/.exec(format.format_note ?? "")?.[1];
  if (dashType === "audio" || dashType === "video") return dashType;
  return AUDIO_EXTENSIONS.has(format.ext) ? "audio" : "video";
};

// Whether the source has audio of its own, apart from any video format.
// Cached per format list: the dropdown asks once for every format it lists.
const audioTrackCache = new WeakMap<Format[], boolean>();
// A plain MP4 download whose codecs yt-dlp leaves unnamed: not an HLS or DASH
// stream, so it isn't a video-only piece waiting for its audio. Instagram lists
// its ready-made H.264 + AAC files this way, beside VP9 DASH video.
const isCodecLessFile = (format: Format) =>
  codecState(format.vcodec) === "unknown" &&
  codecState(format.acodec) === "unknown" &&
  format.ext === "mp4" &&
  (format.protocol === "http" || format.protocol === "https") &&
  !/\bDASH\b/.test(format.format_note ?? "");

const hasAudioTrack = (formats: Format[]) => {
  let hasAudio = audioTrackCache.get(formats);
  if (hasAudio === undefined) {
    hasAudio = formats.some((format) => formatKind(format) === "audio");
    audioTrackCache.set(formats, hasAudio);
  }
  return hasAudio;
};

export const MP3_FORMAT_ID = "bestaudio#mp3";

const mp3Format: Format = {
  format_id: "bestaudio",
  ext: "mp3",
  video_ext: "none",
  protocol: "https",
  resolution: "audio only",
  vcodec: "none",
  acodec: "mp3",
  tbr: null,
  filesize: undefined,
  filesize_approx: undefined,
};

export const getFormats = (video?: Video) => {
  const videoKey = "Video";
  const audioOnlyKey = "Audio Only";
  const videoWithAudio: Format[] = [];
  const audioOnly: Format[] = [];

  if (!video) return { [videoKey]: videoWithAudio, [audioOnlyKey]: audioOnly };

  audioOnly.push(mp3Format);

  // When the Audio Language dropdown is offered, list each track family once,
  // in the original language; the dropdown picks the language at download time.
  // A family with no original-language copy is left whole rather than hidden.
  const original = getAudioLanguages(video)?.original;
  const familiesWithOriginal = new Set(
    video.formats.filter((format) => trackFamily(format) && format.language === original).map(trackFamily),
  );
  const isOtherLanguageCopy = (format: Format) =>
    familiesWithOriginal.has(trackFamily(format)) && format.language !== original;

  // yt-dlp counts an unknown audio codec as audio, so it won't merge a separate
  // track into such a video and the download comes out silent. With no codecs
  // known at all, a video is offered only when it's the source's only sound.
  const hasAudio = hasAudioTrack(video.formats);
  // A format whose audio codec is unknown duplicates one that names it (YouTube
  // lists its HLS audio that way), so it's offered only when none does.
  const hasNamedAudio = video.formats.some((format) => formatKind(format) === "audio" && hasCodec(format).hasAcodec);

  // Instagram lists the same codec-less file several times, as "<id>-0",
  // "<id>-1" and so on, at one size.
  const codecLessFilesSeen = new Set<string>();

  for (const format of video.formats.slice().reverse()) {
    if (isOtherLanguageCopy(format)) continue;
    const kind = formatKind(format);
    const audioCodec = codecState(format.acodec);
    if (kind === "video") {
      if (isCodecLessFile(format)) {
        const key = `${format.format_id.replace(/-\d+$/, "")}|${format.resolution}|${format.tbr}`;
        if (codecLessFilesSeen.has(key)) continue;
        codecLessFilesSeen.add(key);
      } else if (hasAudio && codecState(format.vcodec) === "unknown" && audioCodec === "unknown") continue;
      videoWithAudio.push(format);
    } else if (kind === "audio") {
      if (hasNamedAudio && audioCodec === "unknown") continue;
      audioOnly.push(format);
    }
  }

  // Beside video that has to be merged with separate audio, a complete file
  // comes first, so it's the default pick: Instagram's is H.264, which
  // QuickTime plays, while its DASH video is VP9, which it can't.
  const completeFiles = hasAudio ? videoWithAudio.filter(isCodecLessFile) : [];
  const videoRows = [...completeFiles, ...videoWithAudio.filter((format) => !completeFiles.includes(format))];
  return { [videoKey]: videoRows, [audioOnlyKey]: audioOnly };
};

// Auto-dubbed YouTube videos list each audio-carrying format once per language
// track: yt-dlp suffixes the IDs ("140-3", "96-12", "140-drc") and YouTube marks
// one track original. The family is the shared ID ("140", "96").
const trackFamily = (format: Format) =>
  hasCodec(format).hasAcodec && format.language ? /^(.+)-(?:\d+|drc)$/.exec(format.format_id)?.[1] : undefined;

export type AudioLanguages = { original: string; options: { code: string; name: string }[] };

// The audio languages to offer, original first, or undefined when the video has
// no dubbed tracks. A language tag alone isn't proof of a dub (single-language
// sites tag their formats too), so this needs a track marked original.
export function getAudioLanguages(video?: Video): AudioLanguages | undefined {
  const original = video?.formats.find((format) => trackFamily(format) && isOriginalTrack(format))?.language;
  if (!video || !original) return undefined;
  // YouTube can list the original track twice, under "en-US" and plain "en", at
  // the same bitrate; a track in the original's language is never a dub.
  const others = new Set<string>();
  for (const format of video.formats) {
    if (trackFamily(format) && format.language && baseLanguage(format.language) !== baseLanguage(original)) {
      others.add(format.language);
    }
  }
  if (others.size === 0) return undefined;
  const options = [...others]
    .map((code) => ({ code, name: formatLanguage(code) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { original, options: [{ code: original, name: `${formatLanguage(original)} (original)` }, ...options] };
}

// The --format selector that downloads a format in a given audio language
// (original or dubbed): the same family's copy in that language, or for a
// video-only stream (or MP3), the best audio-only track in that language. Naming
// the original explicitly keeps it from depending on yt-dlp's own ranking.
// Undefined when the format can't be had in that language, e.g. a format with
// its own fixed soundtrack, or a DRC copy of a dub (dubbed tracks have none).
export function getLanguageFormatSelector(format: Format, video: Video, language: string) {
  const { hasVcodec, hasAcodec } = hasCodec(format);
  const family = trackFamily(format);
  if (family) {
    return video.formats.find(
      (other) =>
        trackFamily(other) === family && other.language === language && isDrcTrack(other) === isDrcTrack(format),
    )?.format_id;
  }
  if (hasAcodec && getFormatValue(format, video.formats) !== MP3_FORMAT_ID) return undefined;
  const hasAudio = video.formats.some((other) => !hasCodec(other).hasVcodec && other.language === language);
  if (!hasAudio) return undefined;
  if (!hasVcodec) return `ba[language=${language}]`;
  return format.ext === "webm"
    ? `${format.format_id}+ba[ext=webm][language=${language}]/${format.format_id}+ba[language=${language}]`
    : `${format.format_id}+ba[language=${language}]`;
}

// The dropdown value for a format: its --format selector, then "#" and the
// target extension. `formats` is the video's full list from yt-dlp. A video
// without named audio asks for the best audio track too, unless the source has
// none, where `+bestaudio` would select nothing and fail the download.
export const getFormatValue = (format: Format, formats: Format[]) => {
  const { hasAcodec } = hasCodec(format);
  const id = format.format_id;
  const targetExt = `#${format.ext}`;
  if (hasAcodec || formatKind(format) === "audio" || isCodecLessFile(format) || !hasAudioTrack(formats)) {
    return `${id}${targetExt}`;
  }

  const downloadFormat =
    format.ext === "webm"
      ? `${id}+ba[ext=webm]/${id}+ba[acodec^=opus]/${id}+ba[acodec^=vorbis]/${id}+bestaudio`
      : `${id}+bestaudio`;

  return `${downloadFormat}${targetExt}`;
};

function formatCodec(format: Format) {
  const { hasVcodec } = hasCodec(format);
  return codecName(hasVcodec ? format.vcodec : format.acodec, format.ext) ?? "";
}

function formatDynamicRange(format: Format) {
  return format.dynamic_range && format.dynamic_range !== "SDR" ? format.dynamic_range : "";
}

function formatFps(fps?: number | null) {
  return fps && fps > 30 ? `${Math.round(fps)}fps` : "";
}

// A shorter size, so dropdown rows fit.
function formatShortFilesize(filesize?: number) {
  const size = formatFilesize(filesize);
  const [value, unit] = size.split(" ");
  if (!unit) return size;
  const number = Number(value);
  return `${number >= 10 ? Math.round(number) : number.toFixed(1)} ${unit}`;
}

// The container already implies these codecs, so the row can leave them out.
const impliedAudioCodecs: Record<string, string> = { m4a: "AAC", webm: "Opus", mp3: "MP3" };

const languageNames = new Intl.DisplayNames(["en"], { type: "language", style: "short" });

// `base` drops the region ("pt-BR" -> "Portuguese") to keep dropdown rows short;
// the Audio Language dropdown uses the full name ("Brazilian Portuguese").
export function formatLanguage(language?: string | null, { base = false } = {}) {
  if (!language) return "";
  try {
    return languageNames.of(base ? new Intl.Locale(language).language : language) ?? language;
  } catch {
    return language;
  }
}

const baseLanguage = (language?: string | null) => language?.split("-")[0].toLowerCase();

const isOriginalTrack = (format: Format) => Boolean(format.format_note?.includes("original"));

// "-drc" marks YouTube's dynamic-range-compressed (stable volume) copy of a track.
const isDrcTrack = (format: Format) => format.format_id.endsWith("-drc");

// The row leads with what tells formats apart at a glance: the resolution for
// video, and for audio the language. Videos with several audio tracks (e.g.
// auto-dubbed YouTube videos) list every audio format once per language, so
// those rows would otherwise be indistinguishable. Everything else goes in
// parentheses to keep the row short enough for the dropdown.
export const getFormatTitle = (format: Format, { showVideoLanguage = true } = {}) => {
  const kind = formatKind(format);
  const isVideo = kind === "video";
  const hasAcodec = hasCodec(format).hasAcodec || kind === "audio";
  const language = hasAcodec ? formatLanguage(format.language, { base: true }) : "";
  // yt-dlp leaves the resolution unset when the source doesn't give one.
  const lead = isVideo ? format.resolution || "unknown resolution" : language || format.resolution;
  const traits = [
    // Video rows name a built-in soundtrack only when it isn't the original.
    isVideo && showVideoLanguage && !isOriginalTrack(format) ? language : "",
    isVideo ? formatFps(format.fps) : "",
    isVideo ? formatDynamicRange(format) : "",
    !isVideo && language && isOriginalTrack(format) ? "original" : "",
    !isVideo && isDrcTrack(format) ? "DRC" : "",
    format.ext,
    isVideo || impliedAudioCodecs[format.ext] !== formatCodec(format) ? formatCodec(format) : "",
    formatTbr(format.tbr),
    formatShortFilesize(format.filesize),
  ].filter(Boolean);
  return traits.length ? `${lead} (${traits.join(", ")})` : lead;
};

// Titles for one dropdown section. Two different formats can still read the
// same (e.g. sizes that round alike), so any title shared by several formats
// gets each one's yt-dlp format ID rather than hiding either of them.
export const getFormatTitles = (formats: Format[]) => {
  // A video row names its built-in soundtrack's language only when the list
  // holds more than one; otherwise "English" on every row is noise.
  const videoLanguages = new Set(
    formats
      .filter((format) => hasCodec(format).hasVcodec && hasCodec(format).hasAcodec)
      .map((format) => baseLanguage(format.language)),
  );
  const showVideoLanguage = videoLanguages.size > 1;
  const titles = formats.map((format) => getFormatTitle(format, { showVideoLanguage }));
  const counts = new Map<string, number>();
  for (const title of titles) counts.set(title, (counts.get(title) ?? 0) + 1);
  return titles.map((title, i) =>
    (counts.get(title) ?? 0) > 1 ? `${title.replace(/\)$/, "")}, #${formats[i].format_id})` : title,
  );
};

export function sanitizeVideoTitle(name: string): string {
  const maxLen = 200;
  const invalidChars = isWindows ? ["<", ">", ":", '"', "/", "\\", "|", "?", "*"] : [":"];

  // Trim and remove invalid characters
  let safe = name.trim();
  for (const char of invalidChars) {
    safe = safe.replaceAll(char, "");
  }

  // Remove control characters
  safe = Array.from(safe)
    .filter((char) => char.charCodeAt(0) >= 32)
    .join("");

  // Remove trailing dots and spaces on Windows
  if (isWindows) safe = safe.replace(/[. ]+$/, "");

  // Replace double or more spaces with single space
  safe = safe.replace(/\s+/g, " ");

  // Cap the length. If we have to cut, prefer the last word boundary before the
  // limit so we don't slice mid-word — but only when the title actually exceeds
  // maxLen. (The previous version cut at the last ".!?" anywhere in the title,
  // which truncated "Dr. Mehmet Oz…" to "Dr" and "U.S. Economy" to "U.S".)
  if (safe.length > maxLen) {
    safe = safe.slice(0, maxLen);
    const lastSpace = safe.lastIndexOf(" ");
    if (lastSpace > 0) {
      safe = safe.slice(0, lastSpace);
    }
  }

  return safe.trim() || "untitled";
}

// One video: the numbered one of a post with several, or the one a link names.
// Never both flags: for an X link ending in /video/N, --no-playlist wins over the item number.
export function singleVideoArgs(playlistItem?: number): string[] {
  return playlistItem ? ["--playlist-items", String(playlistItem)] : ["--no-playlist"];
}

type YtdlpReadOptions = {
  log?: (message: string, ...data: unknown[]) => void;
  // Stops the yt-dlp run when the read is canceled.
  signal?: AbortSignal;
};

// Runs yt-dlp --dump-json for loadVideoInfo, logging each run when given a log.
export function ytdlpDumpJson(
  ytdlPath: string,
  { log, signal, playlistItem }: YtdlpReadOptions & { playlistItem?: number } = {},
): VideoInfoSources["dumpJson"] {
  return async (target, referer) => {
    const args = [
      ...getCommonArgs({ throttle: true }),
      ...singleVideoArgs(playlistItem),
      // Overrides a --no-simulate in the user's yt-dlp config.
      "--simulate",
      "--dump-json",
      "--format-sort=res,ext,tbr",
      ...(referer ? ["--referer", referer] : []),
      "--",
      target,
    ];
    log?.("Fetching video info", { ytdlPath, args });
    const result = await execa(ytdlPath, args, { env: getYtdlpEnv(ytdlPath), cancelSignal: signal });
    if (result.stderr) log?.(result.stderr);
    return result.stdout;
  };
}

// Reads a page for the embedded-video search through yt-dlp, so it goes out
// with the same cookies, IPv4 and network settings as the video lookup.
// --no-quiet keeps a yt-dlp config with -q, -j or --print from hiding the dump,
// and a config with -o - moves it to stderr. Without a whole dump, the page is
// fetched directly, logged out.
export function ytdlpFetchPage(
  ytdlPath: string,
  { log, signal }: YtdlpReadOptions = {},
): VideoInfoSources["fetchHtml"] {
  return async (url) => {
    const args = [
      ...getCommonArgs(),
      "--no-quiet",
      "--use-extractors",
      "generic",
      "--dump-pages",
      "--skip-download",
      "--no-playlist",
      "--no-warnings",
      "--",
      url,
    ];
    log?.("No video found by yt-dlp; reading the page for an embedded one", { url });
    // A page is dumped as base64, 4/3 of its size, and may be dumped again after
    // a consent gate, so this allows a few pages at the size limit.
    const result = await execa(ytdlPath, args, {
      env: getYtdlpEnv(ytdlPath),
      reject: false,
      timeout: 60_000,
      maxBuffer: 4 * MAX_PAGE_BYTES,
      cancelSignal: signal,
    });
    signal?.throwIfAborted();
    const page =
      result.isMaxBuffer || result.timedOut ? undefined : parseDumpedPage(`${result.stdout}\n${result.stderr}`);
    if (page) return page;
    log?.("yt-dlp returned no page; fetching it directly", { exitCode: result.exitCode, timedOut: result.timedOut });
    return fetchPageHtml(url);
  };
}
