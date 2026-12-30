/**
 * The default caps and polite delays behind the download limits. Kept apart from
 * `limits.ts`, which reads preferences through `@raycast/api`, so the background
 * download worker can use these numbers without bundling Raycast.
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

/** Most items Pick Items lists when there is no per-run gallery cap (see `galleryPickLimit`). */
export const GALLERY_PICK_LIMIT_UNLIMITED = 100;

/** Polite gallery-dl delays (seconds). */
export const GALLERY_SLEEP = {
  download: "1-3",
  request: 1,
} as const;

/**
 * How long a live job waits for a stream that has not started before it gives up (`The stream didn't start within
 * 24 hours.`). The idle watchdog is off while yt-dlp waits, so without this a wait would never end.
 */
export const LIVE_WAIT_GIVE_UP_MS = 24 * 60 * 60 * 1000;

/**
 * `--wait-for-video` for a stream that has not started, in seconds: yt-dlp waits until the scheduled start, held
 * between these two, and looks again. Far ahead it looks hourly; once the scheduled time has passed, or when the
 * site gives none, it picks a time in the range at random, so a stream that runs late is not asked about every
 * few seconds.
 */
export const LIVE_WAIT_RANGE_SEC = { min: 300, max: 3600 } as const;

/**
 * Free space a live recording needs in its folder: a start is refused below it, and a running recording is stopped
 * and saved below it (or below what finishing it needs, whichever is more).
 */
export const LIVE_MIN_FREE_BYTES = 1_000_000_000;

/** Default for the most recorded content, in hours (the `Live: Maximum Recording Length` preference). */
export const LIVE_MAX_HOURS = 4;

/**
 * Default for the longest video transcribed on this computer from its audio, in hours (the `Transcript: Longest Video
 * Transcribed Locally` preference): a longer one is a long audio download from the site.
 */
export const LOCAL_TRANSCRIPT_MAX_HOURS = 4;

/**
 * Default for the most downloads that run at once (`Limits: Downloads at Once`); the rest wait in the queue. Live
 * recordings are not counted: they have their own limit.
 */
export const DOWNLOADS_AT_ONCE = 3;

/** Default for the most links Download Links queues at once (`Limits: Links per Batch`). */
export const BATCH_MAX_LINKS = 20;

/**
 * Most links one numbered range (`file[001-025].zip`) is expanded to with Limits: Links per Batch off (0, or every
 * limit turned off). With the limit on, a range lists at most as many as one batch takes.
 */
export const RANGE_LIMIT_UNLIMITED = 100;

/** The most links a range is expanded to for a batch cap (`batchMaxLinks()`; undefined: no cap). */
export function rangeLimitFor(batchCap: number | undefined): number {
  return batchCap === undefined ? RANGE_LIMIT_UNLIMITED : batchCap;
}

/** Default for the most live recordings, waiting ones included, that run at once (`Limits: Live Recordings at Once`). */
export const LIVE_RECORDINGS_AT_ONCE = 1;
