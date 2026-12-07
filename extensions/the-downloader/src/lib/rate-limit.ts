import { LocalStorage } from "@raycast/api";
import { Format, Video } from "../types.js";
import { isYouTube } from "./detect.js";
import {
  YOUTUBE_COOLDOWN_MS,
  YOUTUBE_HOURLY_LIMIT,
  YOUTUBE_WINDOW_MS,
  YouTubeSessionKind,
  limitsEnabled,
} from "./limits.js";
import { normalizeUrl } from "./url.js";

const STORAGE_KEY = "the-downloader.yt-rate-limit.v1";

type SessionBucket = "guest" | "account";

type RateLimitState = {
  guest: number[];
  account: number[];
  cooldownUntil?: {
    guest?: number;
    account?: number;
  };
  /** Browser cookie specs where a YouTube Premium format was observed. */
  premiumBrowsers?: string[];
};

const EMPTY_STATE: RateLimitState = { guest: [], account: [] };

function parseState(raw: string | undefined): RateLimitState {
  if (!raw) return { guest: [], account: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<RateLimitState>;
    return {
      guest: Array.isArray(parsed.guest) ? parsed.guest.filter((n) => typeof n === "number" && Number.isFinite(n)) : [],
      account: Array.isArray(parsed.account)
        ? parsed.account.filter((n) => typeof n === "number" && Number.isFinite(n))
        : [],
      cooldownUntil:
        parsed.cooldownUntil && typeof parsed.cooldownUntil === "object"
          ? {
              guest:
                typeof parsed.cooldownUntil.guest === "number" && Number.isFinite(parsed.cooldownUntil.guest)
                  ? parsed.cooldownUntil.guest
                  : undefined,
              account:
                typeof parsed.cooldownUntil.account === "number" && Number.isFinite(parsed.cooldownUntil.account)
                  ? parsed.cooldownUntil.account
                  : undefined,
            }
          : undefined,
      premiumBrowsers: Array.isArray(parsed.premiumBrowsers)
        ? parsed.premiumBrowsers.filter((s): s is string => typeof s === "string" && s.length > 0)
        : undefined,
    };
  } catch {
    return { ...EMPTY_STATE, guest: [], account: [] };
  }
}

async function loadState(): Promise<RateLimitState> {
  return parseState(await LocalStorage.getItem<string>(STORAGE_KEY));
}

async function saveState(state: RateLimitState): Promise<void> {
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function pruneTimestamps(timestamps: number[], now: number): number[] {
  const cutoff = now - YOUTUBE_WINDOW_MS;
  return timestamps.filter((t) => t > cutoff && t <= now + 60_000).sort((a, b) => a - b);
}

function bucketFor(session: YouTubeSessionKind): SessionBucket {
  return session === "guest" ? "guest" : "account";
}

/** True when a yt-dlp format entry represents a YouTube Premium stream (e.g. "1080p Premium"). */
export function isPremiumFormat(format: Pick<Format, "format_note">): boolean {
  return typeof format.format_note === "string" && /\bpremium\b/i.test(format.format_note);
}

/**
 * Automatically determine which YouTube session is active:
 * - `guest`: no browser cookies are passed (`Video: Browser Cookies` off or no browser set).
 * - `premium`: browser cookies are active and a YouTube Premium stream was observed for this browser.
 * - `account`: browser cookies are active (standard signed-in YouTube account).
 */
export function detectYouTubeSession(
  cookiesFromBrowser: string | undefined,
  video?: Pick<Video, "formats">,
  knownPremium = false,
): YouTubeSessionKind {
  if (!cookiesFromBrowser?.trim()) return "guest";
  if (video?.formats?.some(isPremiumFormat) || knownPremium) return "premium";
  return "account";
}

/** Human-readable description of the detected YouTube session. */
export function sessionLabel(session: YouTubeSessionKind): string {
  if (session === "premium") return "your YouTube Premium account";
  if (session === "account") return "your signed-in YouTube account";
  return "a guest session (not signed in)";
}

/** Format a positive minute count plainly: "1 minute", "23 minutes". */
export function formatWaitMinutes(minutes: number): string {
  const n = Math.max(1, Math.ceil(minutes));
  return `${n} minute${n === 1 ? "" : "s"}`;
}

/** True when a YouTube URL points directly at a channel page or channel tab. */
export function isYouTubeChannelUrl(url: string): boolean {
  if (!isYouTube(url)) return false;
  try {
    const pathname = new URL(normalizeUrl(url)).pathname;
    return /^\/(@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)(\/(videos|shorts|streams|live|playlists|featured)?)?\/?$/i.test(
      pathname,
    );
  } catch {
    return false;
  }
}

/** True when a YouTube URL is a pure playlist URL (not a single `watch?v=…&list=…` video). */
export function isYouTubePlaylistUrl(url: string): boolean {
  if (!isYouTube(url)) return false;
  try {
    const parsed = new URL(normalizeUrl(url));
    return /^\/playlist\/?$/i.test(parsed.pathname) && parsed.searchParams.has("list");
  } catch {
    return false;
  }
}

/**
 * Remember whether a browser's signed-in YouTube session has Premium when a video probe sees
 * a Premium format, so later runs (such as Fast Download, which doesn't probe first) know too.
 */
export async function rememberYouTubeSession(
  url: string,
  cookiesFromBrowser: string | undefined,
  video?: Pick<Video, "formats">,
): Promise<YouTubeSessionKind> {
  const spec = cookiesFromBrowser?.trim();
  if (!spec || !isYouTube(url)) return detectYouTubeSession(spec, video);
  const state = await loadState();
  const known = state.premiumBrowsers?.includes(spec) ?? false;
  const detected = detectYouTubeSession(spec, video, known);
  if (detected === "premium" && !known) {
    state.premiumBrowsers = [...(state.premiumBrowsers ?? []), spec];
    await saveState(state);
  }
  return detected;
}

export type RateLimitCheck =
  | {
      allowed: true;
      session: YouTubeSessionKind;
      limit?: number;
      used?: number;
      remaining?: number;
    }
  | {
      allowed: false;
      reason: "cooldown" | "budget";
      session: YouTubeSessionKind;
      waitMinutes: number;
      title: string;
      message: string;
      limit: number;
      used: number;
      remaining: number;
    };

/**
 * Check whether a YouTube download of `count` item(s) is safe to start right now.
 * Automatically detects the session type (`guest` / `account` / `premium`) and refuses with
 * a "Try again in XX minutes" message when a cooldown or rolling hourly safety budget is active.
 */
export async function checkYouTubeRateLimit(opts: {
  url: string;
  cookiesFromBrowser?: string;
  count?: number;
  video?: Pick<Video, "formats">;
  now?: number;
}): Promise<RateLimitCheck> {
  const now = opts.now ?? Date.now();
  const spec = opts.cookiesFromBrowser?.trim();
  if (!limitsEnabled() || !isYouTube(opts.url)) {
    return { allowed: true, session: detectYouTubeSession(spec, opts.video) };
  }

  const state = await loadState();
  const knownPremium = Boolean(spec && state.premiumBrowsers?.includes(spec));
  const session = detectYouTubeSession(spec, opts.video, knownPremium);
  if (session === "premium" && spec && !knownPremium) {
    state.premiumBrowsers = [...(state.premiumBrowsers ?? []), spec];
  }

  const bucketKey = bucketFor(session);
  const timestamps = pruneTimestamps(state[bucketKey], now);
  state[bucketKey] = timestamps;

  const limit = YOUTUBE_HOURLY_LIMIT[session];
  const used = timestamps.length;
  const remaining = Math.max(0, limit - used);

  // 1. Active protective cooldown from a previous YouTube 429 / bot-check / CDN block.
  const cooldownUntil = state.cooldownUntil?.[bucketKey];
  if (cooldownUntil && cooldownUntil > now) {
    const waitMinutes = Math.max(1, Math.ceil((cooldownUntil - now) / 60_000));
    const wait = formatWaitMinutes(waitMinutes);
    const message =
      session === "guest"
        ? `YouTube recently rate-limited this IP (${sessionLabel(session)}). Try again in ${wait}, or turn on Video: Browser Cookies in preferences.`
        : `YouTube recently asked to slow down. Downloads are paused to protect ${sessionLabel(session)} from blocks — try again in ${wait}.`;
    await saveState(state);
    return {
      allowed: false,
      reason: "cooldown",
      session,
      waitMinutes,
      title: "YouTube Cooldown Active",
      message,
      limit,
      used,
      remaining,
    };
  }

  // Clear expired cooldown if present.
  if (cooldownUntil && cooldownUntil <= now && state.cooldownUntil) {
    delete state.cooldownUntil[bucketKey];
  }

  // 2. Rolling 1-hour safety budget.
  const requested = Math.max(1, Math.floor(opts.count ?? 1));
  if (used + requested > limit) {
    const slotsToFree = Math.min(timestamps.length, Math.max(1, used + requested - limit));
    const oldestNeeded = timestamps[slotsToFree - 1] ?? now;
    const waitMs = Math.max(60_000, oldestNeeded + YOUTUBE_WINDOW_MS - now);
    const waitMinutes = Math.max(1, Math.ceil(waitMs / 60_000));
    const wait = formatWaitMinutes(waitMinutes);
    const label = sessionLabel(session);
    const message =
      remaining > 0
        ? `Only ${remaining} of ${limit} hourly YouTube downloads remain for ${label}. Pick up to ${remaining} video${remaining === 1 ? "" : "s"}, or try again in ${wait}.`
        : session === "guest"
          ? `Reached the safe hourly limit for ${label} (${limit} videos/hour). Try again in ${wait}, or turn on Video: Browser Cookies for your signed-in account.`
          : `Reached the safe hourly limit for ${label} (${limit} videos/hour) to protect your account from blocks. Try again in ${wait}.`;
    await saveState(state);
    return {
      allowed: false,
      reason: "budget",
      session,
      waitMinutes,
      title: "YouTube Safety Limit Reached",
      message,
      limit,
      used,
      remaining,
    };
  }

  await saveState(state);
  return { allowed: true, session, limit, used, remaining };
}

/** Record `count` completed YouTube video/audio downloads in the rolling hourly window. */
export async function recordYouTubeDownload(opts: {
  url: string;
  cookiesFromBrowser?: string;
  count?: number;
  video?: Pick<Video, "formats">;
  now?: number;
}): Promise<void> {
  if (!limitsEnabled() || !isYouTube(opts.url)) return;
  const now = opts.now ?? Date.now();
  const count = Math.max(1, Math.floor(opts.count ?? 1));
  const spec = opts.cookiesFromBrowser?.trim();
  const state = await loadState();
  const knownPremium = Boolean(spec && state.premiumBrowsers?.includes(spec));
  const session = detectYouTubeSession(spec, opts.video, knownPremium);
  if (session === "premium" && spec && !knownPremium) {
    state.premiumBrowsers = [...(state.premiumBrowsers ?? []), spec];
  }
  const bucketKey = bucketFor(session);
  const pruned = pruneTimestamps(state[bucketKey], now);
  for (let i = 0; i < count; i++) pruned.push(now);
  state[bucketKey] = pruned;
  await saveState(state);
}

/**
 * True when a yt-dlp failure came from YouTube throttling, bot-checking, or
 * temporarily blocking the session/account (not a generic 403 from an outdated yt-dlp).
 */
export function isYouTubeRateLimitError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return (
    /HTTP Error 429\b|Too Many Requests/i.test(message) ||
    /confirm you['’]?re not a bot/i.test(message) ||
    /This content isn['’]?t available,\s*try again later/i.test(message) ||
    /\brate[- ]limit(?:ed)?\b/i.test(message)
  );
}

export type CooldownNotice = {
  session: YouTubeSessionKind;
  waitMinutes: number;
  title: string;
  message: string;
};

/**
 * Activate a protective cooldown after YouTube returned a rate-limit / bot-check / CDN block,
 * and return a clear message telling the user when to try again.
 */
export async function recordYouTubeRateLimitHit(opts: {
  url: string;
  cookiesFromBrowser?: string;
  video?: Pick<Video, "formats">;
  now?: number;
}): Promise<CooldownNotice | undefined> {
  if (!limitsEnabled() || !isYouTube(opts.url)) return undefined;
  const now = opts.now ?? Date.now();
  const spec = opts.cookiesFromBrowser?.trim();
  const state = await loadState();
  const knownPremium = Boolean(spec && state.premiumBrowsers?.includes(spec));
  const session = detectYouTubeSession(spec, opts.video, knownPremium);
  const bucketKey = bucketFor(session);
  const cooldownMs = YOUTUBE_COOLDOWN_MS[session];
  const until = Math.max(state.cooldownUntil?.[bucketKey] ?? 0, now + cooldownMs);
  state.cooldownUntil = { ...state.cooldownUntil, [bucketKey]: until };
  await saveState(state);

  const waitMinutes = Math.max(1, Math.ceil((until - now) / 60_000));
  const wait = formatWaitMinutes(waitMinutes);
  const message =
    session === "guest"
      ? `YouTube rate-limited this IP (${sessionLabel(session)}). Try again in ${wait}, or turn on Video: Browser Cookies in preferences.`
      : `YouTube temporarily limited requests for ${sessionLabel(session)}. Downloads are paused to protect your account from blocks — try again in ${wait}.`;
  return {
    session,
    waitMinutes,
    title: "YouTube Rate Limit",
    message,
  };
}
