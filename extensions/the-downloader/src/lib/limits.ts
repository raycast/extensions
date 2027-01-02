import { getPreferenceValues } from "@raycast/api";
import {
  BATCH_MAX_LINKS,
  DOWNLOADS_AT_ONCE,
  GALLERY_MAX_FILES,
  GALLERY_PICK_LIMIT_UNLIMITED,
  GALLERY_SLEEP,
  LIMITS_ENABLED,
  PLAYLIST_AUDIO_MAX_ITEMS,
  PLAYLIST_MAX_ITEMS,
  PLAYLIST_PICK_LIMIT,
  PLAYLIST_PICK_LIMIT_UNLIMITED,
  PLAYLIST_SLEEP,
  rangeLimitFor,
  SUBTITLE_SLEEP_SEC,
  YOUTUBE_HOURLY_LIMIT,
  YouTubeSessionKind,
} from "./limit-constants.js";
import { maxRecordingSeconds, recordingsAtOnce } from "./live-form.js";
import { localMaxSeconds, localTranscriptPlatform } from "./local-transcript.js";

/**
 * Download limits and polite pacing for The Downloader.
 *
 * Every default cap and delay lives in `limit-constants.ts` (re-exported here) so
 * the extension stays well under YouTube's rate limits (~300 videos/hr guest,
 * ~2,000 videos/hr signed-in) and protects signed-in accounts from temporary CDN
 * blocks. This file adds what the preferences change.
 *
 * Limits are on by default. Users can change the numbers (0 = no limit) in the
 * "Limits: …" preferences, or turn every limit, cooldown and pause off with
 * "Advanced: Disable Download Limits" — at their own risk.
 */

export * from "./limit-constants.js";

/** The preferences that change a limit, each read by `readLimit` with its default from `limit-constants.ts`. */
export type LimitPreference =
  | "limitYouTubeGuestPerHour"
  | "limitYouTubeSignedInPerHour"
  | "limitPlaylistVideos"
  | "limitPlaylistAudio"
  | "limitGalleryFiles"
  | "limitBatchLinks";

function preferences(): Partial<ExtensionPreferences> {
  try {
    return getPreferenceValues<ExtensionPreferences>();
  } catch {
    return {};
  }
}

/** A whole number, or thousands grouped with a space, a comma or an underscore ("1,000"). */
const LIMIT_TEXT = /^(?:\d+|\d{1,3}(?:[\s,_]\d{3})+)$/;

/** The number a limit's text says, or `undefined` when it isn't one. */
function limitNumber(raw: unknown): number | undefined {
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  if (!LIMIT_TEXT.test(text)) return undefined;
  const n = Number(text.replace(/[\s,_]/g, ""));
  return Number.isSafeInteger(n) ? n : undefined;
}

/**
 * A limit typed in preferences: a whole number from 0 up, where 0 means no limit
 * (`undefined`). Thousands may be grouped with a space, a comma or an underscore
 * ("1,000"). Empty or unreadable text ("abc", "-3", "2.5", "2,5", "0,") keeps
 * `fallback`, so a typo never removes a limit.
 */
export function parseLimit(raw: unknown, fallback: number): number | undefined {
  const n = limitNumber(raw) ?? fallback;
  return n === 0 ? undefined : n;
}

function readLimit(name: LimitPreference, fallback: number): number | undefined {
  return parseLimit(preferences()[name], fallback);
}

/** True when built-in download limits and rate-limit protection are active. */
export function limitsEnabled(): boolean {
  if (!LIMITS_ENABLED) return false;
  return !preferences().disableDownloadLimits;
}

/**
 * Most YouTube downloads per rolling hour for `session`, or `undefined` for no
 * hourly limit (set to 0 in preferences, or every limit turned off). Premium
 * shares the signed-in number.
 */
export function youtubeHourlyLimit(session: YouTubeSessionKind): number | undefined {
  if (!limitsEnabled()) return undefined;
  return session === "guest"
    ? readLimit("limitYouTubeGuestPerHour", YOUTUBE_HOURLY_LIMIT.guest)
    : readLimit("limitYouTubeSignedInPerHour", YOUTUBE_HOURLY_LIMIT[session]);
}

/** Whether downloading an entire channel (multiple tabs) in one run is allowed. */
export function allowChannelDownload(): boolean {
  return !limitsEnabled();
}

/**
 * Most videos listed in the playlist picker: `PLAYLIST_PICK_LIMIT`, or more when a
 * per-run playlist limit was raised above it (up to `PLAYLIST_PICK_LIMIT_UNLIMITED`,
 * which is also the size with no per-run limit). Later videos go in Video Numbers.
 */
export function playlistPickLimit(): number {
  const caps = [playlistMaxItems("video"), playlistMaxItems("audio")];
  if (caps.some((cap) => cap === undefined)) return PLAYLIST_PICK_LIMIT_UNLIMITED;
  const largest = Math.max(...(caps as number[]));
  return Math.min(PLAYLIST_PICK_LIMIT_UNLIMITED, Math.max(PLAYLIST_PICK_LIMIT, largest));
}

/**
 * Most items Pick Items lists for a gallery: as many as one run may save (`Limits: Gallery Files per Run`), so every
 * item listed can be picked; with that limit off, `GALLERY_PICK_LIMIT_UNLIMITED`.
 */
export function galleryPickLimit(): number {
  return galleryLimits().maxFiles ?? GALLERY_PICK_LIMIT_UNLIMITED;
}

/** Per-run playlist cap for `audio` vs `video`, or `undefined` for no cap. */
export function playlistMaxItems(mediaType: "video" | "audio"): number | undefined {
  if (!limitsEnabled()) return undefined;
  return mediaType === "audio"
    ? readLimit("limitPlaylistAudio", PLAYLIST_AUDIO_MAX_ITEMS)
    : readLimit("limitPlaylistVideos", PLAYLIST_MAX_ITEMS);
}

/**
 * Most recorded content one live recording keeps, in seconds (`Live: Maximum Recording Length`); undefined for No
 * Limit. Not lifted by Disable Download Limits: it guards the disk, and has its own No Limit.
 */
export function liveMaxSeconds(): number | undefined {
  return maxRecordingSeconds(preferences().liveMaxRecordingLength);
}

/**
 * Transcript: Transcribe Locally Without Captions, where it can apply: on a Mac with Apple Silicon and on 64-bit
 * Windows. Elsewhere it does nothing, whatever the preference says.
 */
export function localTranscriptOn(): boolean {
  return preferences().transcriptLocal === true && localTranscriptPlatform();
}

/**
 * The longest video transcribed this way, in seconds (`Transcript: Longest Video Transcribed Locally`); undefined for
 * No Limit. Not lifted by Disable Download Limits: it has its own No Limit.
 */
export function localTranscriptMaxSeconds(): number | undefined {
  return localMaxSeconds(preferences().transcriptLocalMaxLength);
}

/** Most live recordings at once, waiting ones included (`Limits: Live Recordings at Once`); undefined with limits off. */
export function liveRecordingsLimit(): number | undefined {
  return recordingsAtOnce(preferences().limitLiveRecordings, limitsEnabled());
}

/** The `Limits: Downloads at Once` choice that means no cap. */
export const DOWNLOADS_AT_ONCE_UNLIMITED = "unlimited";

/**
 * The `Limits: Downloads at Once` preference: how many downloads run at the same time (the rest wait in the queue),
 * or null for No Limit. A missing or unknown value is the default. Not lifted by Disable Download Limits: it has its
 * own No Limit, and it is how much runs on this computer at once, not a site's limit.
 */
export function parseDownloadsAtOnce(pref: unknown): number | null {
  if (pref === DOWNLOADS_AT_ONCE_UNLIMITED) return null;
  const n = typeof pref === "string" && /^\d+$/.test(pref.trim()) ? Number(pref.trim()) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : DOWNLOADS_AT_ONCE;
}

/** How many downloads run at once now (`parseDownloadsAtOnce` of the preference). */
export function downloadsAtOnce(): number | null {
  return parseDownloadsAtOnce(preferences().limitDownloadsAtOnce);
}

/**
 * Most links Download Links queues at once (`Limits: Links per Batch`), or `undefined` for no cap (set to 0, or every
 * limit turned off).
 */
export function batchMaxLinks(): number | undefined {
  if (!limitsEnabled()) return undefined;
  return readLimit("limitBatchLinks", BATCH_MAX_LINKS);
}

/** How many links a numbered range is expanded to (see `rangeLimitFor`). */
export function rangeLimit(): number {
  return rangeLimitFor(batchMaxLinks());
}

/** Polite playlist sleep options for yt-dlp, or `undefined` when limits are off. */
export function playlistSleep(): { requests: number; interval: number; maxInterval: number } | undefined {
  return limitsEnabled() ? { ...PLAYLIST_SLEEP } : undefined;
}

/** Polite subtitle sleep in seconds for yt-dlp, or `undefined` when limits are off. */
export function subtitleSleepSec(): number | undefined {
  return limitsEnabled() ? SUBTITLE_SLEEP_SEC : undefined;
}

/**
 * Gallery cap and sleep options for gallery-dl, or `{}` when limits are off. With
 * the file limit set to 0 the pauses stay and only the cap goes.
 */
export function galleryLimits(): { maxFiles?: number; sleep?: string; sleepRequest?: number } {
  if (!limitsEnabled()) return {};
  const maxFiles = readLimit("limitGalleryFiles", GALLERY_MAX_FILES);
  return {
    ...(maxFiles === undefined ? {} : { maxFiles }),
    sleep: GALLERY_SLEEP.download,
    sleepRequest: GALLERY_SLEEP.request,
  };
}

/** One limit as it applies now, for Check Tools and the widget. */
export type LimitLine = {
  name: LimitPreference;
  label: string;
  /** "30", or "No limit". */
  value: string;
  /** The preference's own text, when it couldn't be read and the default applies instead. */
  unreadable?: string;
};

const LIMIT_LINES: { label: string; name: LimitPreference; fallback: number }[] = [
  { label: "YouTube Videos per Hour (Guest)", name: "limitYouTubeGuestPerHour", fallback: YOUTUBE_HOURLY_LIMIT.guest },
  {
    label: "YouTube Videos per Hour (Signed In)",
    name: "limitYouTubeSignedInPerHour",
    fallback: YOUTUBE_HOURLY_LIMIT.account,
  },
  { label: "Playlist Videos per Run", name: "limitPlaylistVideos", fallback: PLAYLIST_MAX_ITEMS },
  { label: "Playlist Audio Tracks per Run", name: "limitPlaylistAudio", fallback: PLAYLIST_AUDIO_MAX_ITEMS },
  { label: "Gallery Files per Run", name: "limitGalleryFiles", fallback: GALLERY_MAX_FILES },
  { label: "Links per Batch", name: "limitBatchLinks", fallback: BATCH_MAX_LINKS },
];

/**
 * The limits in force: what each preference comes to, and which ones hold
 * text that couldn't be read (preferences can't refuse a typo, so this is
 * where it shows). Every one is "Off" with the limits disabled.
 */
export function limitLines(): LimitLine[] {
  const prefs = preferences();
  const enabled = limitsEnabled();
  return LIMIT_LINES.map(({ label, name, fallback }) => {
    if (!enabled) return { name, label, value: "Off" };
    const raw = prefs[name];
    const typed = typeof raw === "string" ? raw.trim() : "";
    const limit = parseLimit(raw, fallback);
    return {
      name,
      label,
      value: limit === undefined ? "No limit" : String(limit),
      ...(typed && limitNumber(typed) === undefined ? { unreadable: typed } : {}),
    };
  });
}
