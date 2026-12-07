import { randomUUID } from "node:crypto";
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

/** How long an in-flight download reservation holds its slots if a process crashes before settling. */
export const RESERVATION_TTL_MS = 20 * 60 * 1000;

/** How long positive login evidence for a browser spec is remembered before requiring fresh confirmation. */
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

type SessionBucket = "guest" | "account";

type Reservation = {
  id: string;
  bucket: SessionBucket;
  count: number;
  expiresAt: number;
};

type VerifiedSession = {
  kind: "account" | "premium";
  verifiedAt: number;
};

type RateLimitState = {
  guest: number[];
  account: number[];
  reservations?: Reservation[];
  cooldownUntil?: {
    guest?: number;
    account?: number;
  };
  /** Browser cookie specs with recent positive evidence of a YouTube login (and whether Premium was seen). */
  verifiedSessions?: Record<string, VerifiedSession>;
};

const EMPTY_STATE: RateLimitState = { guest: [], account: [] };

const AUTH_AVAILABILITIES = new Set(["private", "subscriber_only", "needs_auth", "premium_only"]);

function parseState(raw: string | undefined): RateLimitState {
  if (!raw) return { guest: [], account: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<RateLimitState>;
    const reservations = Array.isArray(parsed.reservations)
      ? parsed.reservations.filter(
          (r): r is Reservation =>
            !!r &&
            typeof r === "object" &&
            typeof r.id === "string" &&
            (r.bucket === "guest" || r.bucket === "account") &&
            typeof r.count === "number" &&
            Number.isFinite(r.count) &&
            r.count > 0 &&
            typeof r.expiresAt === "number" &&
            Number.isFinite(r.expiresAt),
        )
      : undefined;

    const verifiedSessions: Record<string, VerifiedSession> = {};
    if (parsed.verifiedSessions && typeof parsed.verifiedSessions === "object") {
      for (const [spec, entry] of Object.entries(parsed.verifiedSessions)) {
        if (
          spec &&
          entry &&
          typeof entry === "object" &&
          (entry.kind === "account" || entry.kind === "premium") &&
          typeof entry.verifiedAt === "number" &&
          Number.isFinite(entry.verifiedAt)
        ) {
          verifiedSessions[spec] = { kind: entry.kind, verifiedAt: entry.verifiedAt };
        }
      }
    }

    return {
      guest: Array.isArray(parsed.guest) ? parsed.guest.filter((n) => typeof n === "number" && Number.isFinite(n)) : [],
      account: Array.isArray(parsed.account)
        ? parsed.account.filter((n) => typeof n === "number" && Number.isFinite(n))
        : [],
      reservations,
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
      verifiedSessions: Object.keys(verifiedSessions).length > 0 ? verifiedSessions : undefined,
    };
  } catch {
    return { ...EMPTY_STATE, guest: [], account: [] };
  }
}

/** Serialize storage mutations within one command process so concurrent checks don't overwrite each other. */
let stateChain: Promise<unknown> = Promise.resolve();

function withStateLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = stateChain.then(fn, fn);
  stateChain = next.catch(() => undefined);
  return next;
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

function pruneReservations(reservations: Reservation[] | undefined, now: number): Reservation[] {
  if (!reservations?.length) return [];
  return reservations.filter((r) => r.expiresAt > now);
}

function reservedCount(reservations: Reservation[], bucket: SessionBucket): number {
  let total = 0;
  for (const r of reservations) {
    if (r.bucket === bucket) total += r.count;
  }
  return total;
}

function bucketFor(session: YouTubeSessionKind): SessionBucket {
  return session === "guest" ? "guest" : "account";
}

function getRememberedSession(
  state: RateLimitState,
  spec: string | undefined,
  now: number,
): "account" | "premium" | undefined {
  if (!spec || !state.verifiedSessions) return undefined;
  const entry = state.verifiedSessions[spec];
  if (!entry) return undefined;
  if (now - entry.verifiedAt > SESSION_TTL_MS) {
    delete state.verifiedSessions[spec];
    return undefined;
  }
  return entry.kind;
}

/** True when a yt-dlp format entry represents a YouTube Premium stream (e.g. "1080p Premium"). */
export function isPremiumFormat(format: Pick<Format, "format_note">): boolean {
  return typeof format.format_note === "string" && /\bpremium\b/i.test(format.format_note);
}

/**
 * Positive evidence from yt-dlp metadata that the passed cookies belong to an active
 * signed-in YouTube session (never inferred merely from selecting a browser name):
 * - A Premium format note (e.g. "1080p Premium") -> `"premium"`.
 * - Auth-gated availability (`private`, `subscriber_only`, `needs_auth`, `premium_only`),
 *   or an age-restricted video whose streams were extracted -> `"account"`.
 */
export function loginEvidenceFromVideo(
  video?: Partial<Pick<Video, "formats" | "availability" | "age_limit">>,
): "account" | "premium" | undefined {
  if (!video) return undefined;
  if (video.formats?.some(isPremiumFormat)) return "premium";
  if (typeof video.availability === "string" && AUTH_AVAILABILITIES.has(video.availability)) return "account";
  if (typeof video.age_limit === "number" && video.age_limit >= 18 && (video.formats?.length ?? 0) > 0) {
    return "account";
  }
  return undefined;
}

/**
 * Determine which YouTube session applies:
 * - `guest`: no browser cookies are passed, OR a browser is selected without positive evidence
 *   of an active YouTube login in that profile (conservative default).
 * - `premium`: cookies are active and Premium login evidence was observed for this browser.
 * - `account`: cookies are active and YouTube login evidence was observed for this browser.
 */
export function detectYouTubeSession(
  cookiesFromBrowser: string | undefined,
  video?: Partial<Pick<Video, "formats" | "availability" | "age_limit">>,
  remembered?: "account" | "premium",
): YouTubeSessionKind {
  if (!cookiesFromBrowser?.trim()) return "guest";
  const evidence = loginEvidenceFromVideo(video);
  if (evidence === "premium" || remembered === "premium") return "premium";
  if (evidence === "account" || remembered === "account") return "account";
  return "guest";
}

/** Human-readable description of the detected YouTube session. */
export function sessionLabel(session: YouTubeSessionKind, cookiesConfigured = false): string {
  if (session === "premium") return "your YouTube Premium account";
  if (session === "account") return "your signed-in YouTube account";
  return cookiesConfigured ? "this session (no signed-in YouTube account detected)" : "a guest session (not signed in)";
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

function recordEvidenceOnState(
  state: RateLimitState,
  spec: string | undefined,
  video: Partial<Pick<Video, "formats" | "availability" | "age_limit">> | undefined,
  now: number,
): YouTubeSessionKind {
  const remembered = getRememberedSession(state, spec, now);
  const detected = detectYouTubeSession(spec, video, remembered);
  const evidence = spec ? loginEvidenceFromVideo(video) : undefined;
  if (spec && evidence) {
    const kind: "account" | "premium" = evidence === "premium" || remembered === "premium" ? "premium" : "account";
    state.verifiedSessions = { ...state.verifiedSessions, [spec]: { kind, verifiedAt: now } };
  }
  return detected;
}

/**
 * Remember positive YouTube login / Premium evidence observed during a video probe,
 * so later runs (such as Fast Download, which doesn't probe first) know too.
 */
export function rememberYouTubeSession(
  url: string,
  cookiesFromBrowser: string | undefined,
  video?: Partial<Pick<Video, "formats" | "availability" | "age_limit">>,
  now = Date.now(),
): Promise<YouTubeSessionKind> {
  const spec = cookiesFromBrowser?.trim();
  if (!spec || !isYouTube(url)) return Promise.resolve(detectYouTubeSession(spec, video));
  return withStateLock(async () => {
    const state = await loadState();
    const detected = recordEvidenceOnState(state, spec, video, now);
    await saveState(state);
    return detected;
  });
}

export type CooldownCheck =
  | { blocked: false; session: YouTubeSessionKind }
  | {
      blocked: true;
      session: YouTubeSessionKind;
      waitMinutes: number;
      title: string;
      message: string;
    };

function buildCooldownMessage(session: YouTubeSessionKind, waitMinutes: number, cookiesConfigured: boolean): string {
  const wait = formatWaitMinutes(waitMinutes);
  if (session === "guest") {
    return cookiesConfigured
      ? `YouTube recently rate-limited this session. Try again in ${wait}.`
      : `YouTube recently rate-limited this IP (${sessionLabel(session)}). Try again in ${wait}, or turn on Video: Browser Cookies in preferences.`;
  }
  return `YouTube recently asked to slow down. Downloads are paused to protect ${sessionLabel(session)} from blocks — try again in ${wait}.`;
}

/**
 * Read-only check for an active YouTube cooldown (without consuming hourly download slots).
 * Used before metadata probes (`fetchVideoInfo` / `fetchPlaylist`) so retries can't keep
 * hitting YouTube while a bot-check or 429 cooldown is active.
 */
export function checkYouTubeCooldown(opts: {
  url: string;
  cookiesFromBrowser?: string;
  now?: number;
}): Promise<CooldownCheck> {
  const now = opts.now ?? Date.now();
  const spec = opts.cookiesFromBrowser?.trim();
  if (!limitsEnabled() || !isYouTube(opts.url)) {
    return Promise.resolve({ blocked: false, session: detectYouTubeSession(spec) });
  }
  return withStateLock(async () => {
    const state = await loadState();
    const remembered = getRememberedSession(state, spec, now);
    const session = detectYouTubeSession(spec, undefined, remembered);
    const bucketKey = bucketFor(session);
    const cooldownUntil = state.cooldownUntil?.[bucketKey];
    if (cooldownUntil && cooldownUntil > now) {
      const waitMinutes = Math.max(1, Math.ceil((cooldownUntil - now) / 60_000));
      return {
        blocked: true,
        session,
        waitMinutes,
        title: "YouTube Cooldown Active",
        message: buildCooldownMessage(session, waitMinutes, Boolean(spec)),
      };
    }
    return { blocked: false, session };
  });
}

export type RateLimitCheck =
  | {
      allowed: true;
      session: YouTubeSessionKind;
      reservationId?: string;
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

function evaluateBudget(
  state: RateLimitState,
  opts: {
    url: string;
    cookiesFromBrowser?: string;
    count?: number;
    video?: Partial<Pick<Video, "formats" | "availability" | "age_limit">>;
    now: number;
    reserve: boolean;
  },
): RateLimitCheck {
  const { now } = opts;
  const spec = opts.cookiesFromBrowser?.trim();
  const session = recordEvidenceOnState(state, spec, opts.video, now);
  const bucketKey = bucketFor(session);

  const timestamps = pruneTimestamps(state[bucketKey], now);
  state[bucketKey] = timestamps;
  const reservations = pruneReservations(state.reservations, now);
  state.reservations = reservations;

  const limit = YOUTUBE_HOURLY_LIMIT[session];
  const activeReserved = reservedCount(reservations, bucketKey);
  const used = timestamps.length + activeReserved;
  const remaining = Math.max(0, limit - used);

  // 1. Active protective cooldown from a previous YouTube 429 / bot-check / CDN block.
  const cooldownUntil = state.cooldownUntil?.[bucketKey];
  if (cooldownUntil && cooldownUntil > now) {
    const waitMinutes = Math.max(1, Math.ceil((cooldownUntil - now) / 60_000));
    return {
      allowed: false,
      reason: "cooldown",
      session,
      waitMinutes,
      title: "YouTube Cooldown Active",
      message: buildCooldownMessage(session, waitMinutes, Boolean(spec)),
      limit,
      used,
      remaining,
    };
  }
  if (cooldownUntil && cooldownUntil <= now && state.cooldownUntil) {
    delete state.cooldownUntil[bucketKey];
  }

  // 2. Rolling 1-hour safety budget (including in-flight reservations).
  const requested = Math.max(1, Math.floor(opts.count ?? 1));
  if (used + requested > limit) {
    const needed = Math.max(1, used + requested - limit);
    let waitMs: number;
    if (timestamps.length >= needed) {
      const oldestNeeded = timestamps[needed - 1];
      waitMs = Math.max(60_000, oldestNeeded + YOUTUBE_WINDOW_MS - now);
    } else if (timestamps.length > 0) {
      waitMs = Math.max(60_000, timestamps[0] + YOUTUBE_WINDOW_MS - now);
    } else {
      // Blocked solely by other in-flight reservations.
      const nextExpiring = reservations
        .filter((r) => r.bucket === bucketKey)
        .map((r) => r.expiresAt)
        .sort((a, b) => a - b)[0];
      waitMs = nextExpiring ? Math.max(60_000, nextExpiring - now) : 60_000;
    }
    const waitMinutes = Math.max(1, Math.ceil(waitMs / 60_000));
    const wait = formatWaitMinutes(waitMinutes);
    const label = sessionLabel(session, Boolean(spec));
    const message =
      remaining > 0
        ? `Only ${remaining} of ${limit} hourly YouTube downloads remain for ${label}. Pick up to ${remaining} video${remaining === 1 ? "" : "s"}, or try again in ${wait}.`
        : session === "guest"
          ? spec
            ? `Reached the safe hourly limit (${limit} YouTube videos/hour). Try again in ${wait}.`
            : `Reached the safe hourly limit for ${label} (${limit} videos/hour). Try again in ${wait}, or turn on Video: Browser Cookies for your signed-in account.`
          : `Reached the safe hourly limit for ${label} (${limit} videos/hour) to protect your account from blocks. Try again in ${wait}.`;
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

  if (opts.reserve) {
    const reservationId = randomUUID();
    state.reservations = [
      ...reservations,
      { id: reservationId, bucket: bucketKey, count: requested, expiresAt: now + RESERVATION_TTL_MS },
    ];
    return {
      allowed: true,
      session,
      reservationId,
      limit,
      used: used + requested,
      remaining: Math.max(0, limit - (used + requested)),
    };
  }

  return { allowed: true, session, limit, used, remaining };
}

/**
 * Check whether a YouTube download of `count` item(s) is safe to start right now without reserving slots.
 */
export function checkYouTubeRateLimit(opts: {
  url: string;
  cookiesFromBrowser?: string;
  count?: number;
  video?: Partial<Pick<Video, "formats" | "availability" | "age_limit">>;
  now?: number;
}): Promise<RateLimitCheck> {
  const now = opts.now ?? Date.now();
  const spec = opts.cookiesFromBrowser?.trim();
  if (!limitsEnabled() || !isYouTube(opts.url)) {
    return Promise.resolve({ allowed: true, session: detectYouTubeSession(spec, opts.video) });
  }
  return withStateLock(async () => {
    const state = await loadState();
    const result = evaluateBudget(state, { ...opts, now, reserve: false });
    await saveState(state);
    return result;
  });
}

/**
 * Check the YouTube cooldown and rolling hourly budget AND atomically reserve `count` slots
 * before spawning yt-dlp, so concurrent commands (Download + Fast Download + AI tool) cannot
 * exceed the hourly cap. Always pair with `settleYouTubeReservation` in a `finally` block.
 */
export function reserveYouTubeDownload(opts: {
  url: string;
  cookiesFromBrowser?: string;
  count?: number;
  video?: Partial<Pick<Video, "formats" | "availability" | "age_limit">>;
  now?: number;
}): Promise<RateLimitCheck> {
  const now = opts.now ?? Date.now();
  const spec = opts.cookiesFromBrowser?.trim();
  if (!limitsEnabled() || !isYouTube(opts.url)) {
    return Promise.resolve({ allowed: true, session: detectYouTubeSession(spec, opts.video) });
  }
  return withStateLock(async () => {
    const state = await loadState();
    const result = evaluateBudget(state, { ...opts, now, reserve: true });
    await saveState(state);
    return result;
  });
}

/**
 * Release a reservation and record the exact number of downloads that actually completed
 * (`0` on immediate failure/cancel before any file saved, or `N` on success/partial playlist/mid-run Stop).
 */
export function settleYouTubeReservation(opts: {
  reservationId?: string;
  actualCount: number;
  now?: number;
}): Promise<void> {
  if (!opts.reservationId) return Promise.resolve();
  const now = opts.now ?? Date.now();
  const count = Math.max(0, Math.floor(opts.actualCount));
  return withStateLock(async () => {
    const state = await loadState();
    const existing = state.reservations ?? [];
    const found = existing.find((r) => r.id === opts.reservationId);
    state.reservations = pruneReservations(
      existing.filter((r) => r.id !== opts.reservationId),
      now,
    );
    if (found && count > 0) {
      const pruned = pruneTimestamps(state[found.bucket], now);
      for (let i = 0; i < count; i++) pruned.push(now);
      state[found.bucket] = pruned;
    }
    await saveState(state);
  });
}

/** Record `count` completed YouTube video/audio downloads in the rolling hourly window. */
export function recordYouTubeDownload(opts: {
  url: string;
  cookiesFromBrowser?: string;
  count?: number;
  video?: Partial<Pick<Video, "formats" | "availability" | "age_limit">>;
  now?: number;
}): Promise<void> {
  if (!limitsEnabled() || !isYouTube(opts.url)) return Promise.resolve();
  const now = opts.now ?? Date.now();
  const count = Math.max(1, Math.floor(opts.count ?? 1));
  const spec = opts.cookiesFromBrowser?.trim();
  return withStateLock(async () => {
    const state = await loadState();
    const session = recordEvidenceOnState(state, spec, opts.video, now);
    const bucketKey = bucketFor(session);
    const pruned = pruneTimestamps(state[bucketKey], now);
    for (let i = 0; i < count; i++) pruned.push(now);
    state[bucketKey] = pruned;
    await saveState(state);
  });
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

/** True when YouTube says the session isn't signed in (so any remembered login for that browser is stale). */
function impliesNotSignedIn(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /Sign in to confirm/i.test(message);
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
export function recordYouTubeRateLimitHit(opts: {
  url: string;
  cookiesFromBrowser?: string;
  video?: Partial<Pick<Video, "formats" | "availability" | "age_limit">>;
  error?: unknown;
  now?: number;
}): Promise<CooldownNotice | undefined> {
  if (!limitsEnabled() || !isYouTube(opts.url)) return Promise.resolve(undefined);
  const now = opts.now ?? Date.now();
  const spec = opts.cookiesFromBrowser?.trim();
  return withStateLock(async () => {
    const state = await loadState();
    // If YouTube says "Sign in to confirm...", any remembered login for this browser is stale.
    if (spec && impliesNotSignedIn(opts.error) && state.verifiedSessions?.[spec]) {
      delete state.verifiedSessions[spec];
    }
    const remembered = getRememberedSession(state, spec, now);
    const session = detectYouTubeSession(spec, opts.video, remembered);
    const bucketKey = bucketFor(session);
    const cooldownMs = YOUTUBE_COOLDOWN_MS[session];
    const until = Math.max(state.cooldownUntil?.[bucketKey] ?? 0, now + cooldownMs);
    state.cooldownUntil = { ...state.cooldownUntil, [bucketKey]: until };
    await saveState(state);

    const waitMinutes = Math.max(1, Math.ceil((until - now) / 60_000));
    const wait = formatWaitMinutes(waitMinutes);
    const message =
      session === "guest"
        ? spec
          ? `YouTube rate-limited this session. Try again in ${wait}.`
          : `YouTube rate-limited this IP (${sessionLabel(session)}). Try again in ${wait}, or turn on Video: Browser Cookies in preferences.`
        : `YouTube temporarily limited requests for ${sessionLabel(session)}. Downloads are paused to protect your account from blocks — try again in ${wait}.`;
    return {
      session,
      waitMinutes,
      title: "YouTube Rate Limit",
      message,
    };
  });
}
