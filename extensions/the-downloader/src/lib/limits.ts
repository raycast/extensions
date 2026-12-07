/**
 * Download limits and polite pacing for the Store build.
 *
 * Every cap and delay lives in this one file so the extension stays well under
 * YouTube's rate limits (~300 videos/hr guest, ~2,000 videos/hr signed-in) and
 * protects signed-in accounts from temporary CDN blocks.
 *
 * For a personal/local build without caps, flip `LIMITS_ENABLED` to `false`.
 */

export type YouTubeSessionKind = "guest" | "account" | "premium";

/** Master switch: `true` for the Store build; set `false` in a personal/local build to lift all caps and pauses. */
export const LIMITS_ENABLED = true;

/** Rolling window used to count recent YouTube downloads (1 hour). */
export const YOUTUBE_WINDOW_MS = 60 * 60 * 1000;

/**
 * Maximum YouTube downloads allowed per rolling hour for each detected session:
 * - `guest`: no browser cookies (YouTube's guest IP limit is ~300/hr; stay far below bot checks).
 * - `account`: browser cookies enabled (YouTube's account limit is ~2,000/hr, but hitting it
 *   causes an account-wide CDN block across devices — stay conservative).
 * - `premium`: browser cookies enabled + YouTube Premium detected in video formats (same API/CDN
 *   ceiling as `account`, and a paid account has more to lose if blocked).
 */
export const YOUTUBE_HOURLY_LIMIT: Record<YouTubeSessionKind, number> = {
  guest: 15,
  account: 30,
  premium: 30,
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

/** Most videos the Download form lists to choose from in a playlist. */
export const PLAYLIST_PICK_LIMIT = LIMITS_ENABLED ? 100 : 300;

/** Most videos downloaded from a playlist in one run (video mode). */
export const PLAYLIST_MAX_ITEMS = 10;

/** Most audio tracks downloaded from a playlist in one run (audio mode). */
export const PLAYLIST_AUDIO_MAX_ITEMS = 5;

/** Whether downloading an entire channel (multiple tabs) in one run is allowed. */
export const ALLOW_CHANNEL_DOWNLOAD = !LIMITS_ENABLED;

/** Polite yt-dlp delays (seconds) between items of a playlist download. */
export const PLAYLIST_SLEEP = {
  requests: 1,
  interval: 2,
  maxInterval: 5,
} as const;

/** Polite yt-dlp delay (seconds) before downloading subtitles (YouTube rate-limits captions aggressively). */
export const SUBTITLE_SLEEP_SEC = 2;

/** Most files downloaded from an image gallery in one run (`gallery-dl --range`). */
export const GALLERY_MAX_FILES = 30;

/** Polite gallery-dl delays (seconds). */
export const GALLERY_SLEEP = {
  download: "1-3",
  request: 1,
} as const;

/** Per-run playlist cap for `audio` vs `video`, or `undefined` when limits are off. */
export function playlistMaxItems(mediaType: "video" | "audio"): number | undefined {
  if (!LIMITS_ENABLED) return undefined;
  return mediaType === "audio" ? PLAYLIST_AUDIO_MAX_ITEMS : PLAYLIST_MAX_ITEMS;
}

/** Polite playlist sleep options for yt-dlp, or `undefined` when limits are off. */
export function playlistSleep(): { requests: number; interval: number; maxInterval: number } | undefined {
  return LIMITS_ENABLED ? { ...PLAYLIST_SLEEP } : undefined;
}

/** Polite subtitle sleep in seconds for yt-dlp, or `undefined` when limits are off. */
export function subtitleSleepSec(): number | undefined {
  return LIMITS_ENABLED ? SUBTITLE_SLEEP_SEC : undefined;
}

/** Gallery cap and sleep options for gallery-dl, or `{}` when limits are off. */
export function galleryLimits(): { maxFiles?: number; sleep?: string; sleepRequest?: number } {
  if (!LIMITS_ENABLED) return {};
  return {
    maxFiles: GALLERY_MAX_FILES,
    sleep: GALLERY_SLEEP.download,
    sleepRequest: GALLERY_SLEEP.request,
  };
}
