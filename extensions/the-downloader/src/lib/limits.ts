import { getPreferenceValues } from "@raycast/api";

/**
 * Download limits and polite pacing for The Downloader.
 *
 * Every cap and delay lives in this one file so the extension stays well under
 * YouTube's rate limits (~300 videos/hr guest, ~2,000 videos/hr signed-in) and
 * protects signed-in accounts from temporary CDN blocks.
 *
 * Limits are on by default. Users can change the numbers (0 = no limit) in the
 * "Limits: …" preferences, or turn every limit, cooldown and pause off with
 * "Advanced: Disable Download Limits" — at their own risk.
 */

export type YouTubeSessionKind = "guest" | "account" | "premium";

/** Master switch in code. The `Advanced: Disable Download Limits` preference turns the limits off too. */
export const LIMITS_ENABLED = true;

/** Rolling window used to count recent YouTube downloads (1 hour). */
export const YOUTUBE_WINDOW_MS = 60 * 60 * 1000;

/**
 * Default YouTube downloads allowed per rolling hour for each detected session
 * (the `Limits: YouTube Videos per Hour` preferences change them):
 * - `guest`: no browser cookies (YouTube's guest IP limit is ~300/hr; stay far below bot checks).
 * - `account`: browser cookies enabled (YouTube's account limit is ~2,000/hr, but hitting it
 *   causes an account-wide CDN block across devices — stay conservative).
 * - `premium`: browser cookies enabled + YouTube Premium detected in video formats (same API/CDN
 *   ceiling as `account`, and a paid account has more to lose if blocked).
 */
export const YOUTUBE_HOURLY_LIMIT: Record<YouTubeSessionKind, number> = {
  guest: 30,
  account: 60,
  premium: 60,
};

/**
 * Protective cooldown after YouTube itself returns a rate-limit, bot-check, or CDN-block error.
 * Longer for signed-in accounts so retries can't escalate a soft limit into a multi-day account block.
 */
export const YOUTUBE_COOLDOWN_MS: Record<YouTubeSessionKind, number> = {
  guest: 20 * 60 * 1000,
  account: 60 * 60 * 1000,
  premium: 60 * 60 * 1000,
};

/** Videos listed in the playlist picker with the default per-run limits (see `playlistPickLimit`). */
export const PLAYLIST_PICK_LIMIT = 100;

/** Most videos the playlist picker ever lists: with no per-run limit, or one raised this high. */
export const PLAYLIST_PICK_LIMIT_UNLIMITED = 300;

/** Default for the most videos downloaded from a playlist in one run (video mode). */
export const PLAYLIST_MAX_ITEMS = 20;

/** Default for the most audio tracks downloaded from a playlist in one run (audio mode). */
export const PLAYLIST_AUDIO_MAX_ITEMS = 10;

/** Polite yt-dlp delays (seconds) between items of a playlist download. */
export const PLAYLIST_SLEEP = {
  requests: 1,
  interval: 2,
  maxInterval: 5,
} as const;

/** Polite yt-dlp delay (seconds) before downloading subtitles (YouTube rate-limits captions aggressively). */
export const SUBTITLE_SLEEP_SEC = 2;

/** Default for the most files downloaded from an image gallery in one run (`gallery-dl --range`). */
export const GALLERY_MAX_FILES = 60;

/** Polite gallery-dl delays (seconds). */
export const GALLERY_SLEEP = {
  download: "1-3",
  request: 1,
} as const;

/** The preferences that change a limit, each read by `readLimit` with the default above. */
export type LimitPreference =
  | "limitYouTubeGuestPerHour"
  | "limitYouTubeSignedInPerHour"
  | "limitPlaylistVideos"
  | "limitPlaylistAudio"
  | "limitGalleryFiles";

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

/** Per-run playlist cap for `audio` vs `video`, or `undefined` for no cap. */
export function playlistMaxItems(mediaType: "video" | "audio"): number | undefined {
  if (!limitsEnabled()) return undefined;
  return mediaType === "audio"
    ? readLimit("limitPlaylistAudio", PLAYLIST_AUDIO_MAX_ITEMS)
    : readLimit("limitPlaylistVideos", PLAYLIST_MAX_ITEMS);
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
