import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { LocalStorage, environment } from "@raycast/api";
import { Format, Video } from "../types.js";
import { isYouTube } from "./detect.js";
import {
  YOUTUBE_COOLDOWN_MS,
  YOUTUBE_WINDOW_MS,
  YouTubeSessionKind,
  limitsEnabled,
  youtubeHourlyLimit,
} from "./limits.js";
import type { JobReservation } from "./jobs/files.js";
import { isSiteBlock } from "./site-block.js";
import { normalizeUrl } from "./url.js";

export const RATE_LIMIT_STORAGE_KEY = "the-downloader.yt-rate-limit.v1";
const STORAGE_KEY = RATE_LIMIT_STORAGE_KEY;

/** How many settled reservation ids are remembered, so a reservation settled twice is counted once. */
const SETTLED_KEEP = 50;

/** How long an in-flight download reservation holds its slots if a process crashes before settling. */
export const RESERVATION_TTL_MS = 20 * 60 * 1000;

/** How often a running download renews its reservation, so a long one keeps its slots. */
const RESERVATION_RENEW_MS = RESERVATION_TTL_MS / 4;

/** A reservation nobody settled stops being renewed after this long. Its files still count when it is settled. */
export const RESERVATION_MAX_HOLD_MS = 6 * 60 * 60 * 1000;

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
  /** The last reservation ids that were settled, oldest first: a second settle of one of them counts nothing. */
  settled?: string[];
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

    const settled = Array.isArray(parsed.settled)
      ? parsed.settled.filter((id): id is string => typeof id === "string")
      : undefined;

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
      settled,
    };
  } catch {
    return { ...EMPTY_STATE, guest: [], account: [] };
  }
}

/** A lock older than this was left by a command that died holding it. */
const LOCK_STALE_MS = 10_000;

/** How long to wait for another command's lock before going on without it: a download is never held up by it. */
const LOCK_WAIT_MS = 3_000;

const LOCK_RETRY_MS = 25;

/** The folder whose existence is the lock all of the extension's commands share. */
export function rateLimitLockPath(): string {
  return path.join(environment.supportPath, "yt-rate-limit.lock");
}

/**
 * Take the lock the commands share and return what gives it back. Each command runs on its own
 * and LocalStorage has no transactions, so without it the form and Fast Download could both read
 * the same free slots and both take them. Making a folder either succeeds or finds it there.
 */
async function lockAcrossCommands(): Promise<() => Promise<void>> {
  const unlocked = () => Promise.resolve();
  const dir = rateLimitLockPath();
  const deadline = Date.now() + LOCK_WAIT_MS;
  try {
    while (Date.now() <= deadline) {
      try {
        await fs.promises.mkdir(dir);
        return () => fs.promises.rmdir(dir).catch(() => undefined);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT") {
          await fs.promises.mkdir(path.dirname(dir), { recursive: true });
          continue;
        }
        if (code !== "EEXIST") return unlocked;
      }
      const age = await fs.promises.stat(dir).then(
        (stat) => Date.now() - stat.mtimeMs,
        () => 0,
      );
      if (age > LOCK_STALE_MS) await fs.promises.rmdir(dir).catch(() => undefined);
      else await new Promise((resolve) => setTimeout(resolve, LOCK_RETRY_MS));
    }
  } catch {
    // A support folder that can't be written: the count still works within this command.
  }
  return unlocked;
}

/** Storage changes run one at a time: in this command by the chain, across commands by the shared lock. */
let stateChain: Promise<unknown> = Promise.resolve();

function withStateLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = async () => {
    const unlock = await lockAcrossCommands();
    try {
      return await fn();
    } finally {
      await unlock();
    }
  };
  const next = stateChain.then(run, run);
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
  return cookiesConfigured ? "this session (no signed-in YouTube account detected)" : "a guest session";
}

/** Format a positive minute count plainly: "1 minute", "23 minutes". */
export function formatWaitMinutes(minutes: number): string {
  const n = Math.max(1, Math.ceil(minutes));
  return `${n} minute${n === 1 ? "" : "s"}`;
}

const CHANNEL_PATH = String.raw`\/(?:@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)`;
const WHOLE_CHANNEL_RE = new RegExp(`^${CHANNEL_PATH}(?:\\/(?:featured|playlists))?\\/?$`, "i");
const CHANNEL_TAB_RE = new RegExp(`^${CHANNEL_PATH}\\/(?:videos|shorts|streams)\\/?$`, "i");

function youTubePathMatches(url: string, pattern: RegExp): boolean {
  if (!isYouTube(url)) return false;
  try {
    return pattern.test(new URL(normalizeUrl(url)).pathname);
  } catch {
    return false;
  }
}

/** True for a whole YouTube channel: its home page or its list of playlists, each of which holds several lists. */
export function isYouTubeChannelUrl(url: string): boolean {
  return youTubePathMatches(url, WHOLE_CHANNEL_RE);
}

/** True for one tab of a YouTube channel (Videos, Shorts, Live): a single list, downloaded like a playlist. */
export function isYouTubeChannelTabUrl(url: string): boolean {
  return youTubePathMatches(url, CHANNEL_TAB_RE);
}

/**
 * True when a YouTube URL is a pure playlist URL: `playlist?list=…`, or
 * `watch?list=…` with no video, which yt-dlp reads as the playlist too. A
 * `watch?v=…&list=…` link is its single video.
 */
export function isYouTubePlaylistUrl(url: string): boolean {
  if (!isYouTube(url)) return false;
  try {
    const parsed = new URL(normalizeUrl(url));
    if (!parsed.searchParams.has("list")) return false;
    if (/^\/playlist\/?$/i.test(parsed.pathname)) return true;
    return /^\/watch\/?$/i.test(parsed.pathname) && !parsed.searchParams.has("v");
  } catch {
    return false;
  }
}

/** True for a YouTube link that is a list by its address: a playlist, or one tab of a channel. */
export function isYouTubeListUrl(url: string): boolean {
  return isYouTubePlaylistUrl(url) || isYouTubeChannelTabUrl(url);
}

/**
 * What a list download asks `reserveYouTubeDownload` for. Videos picked by
 * hand are reserved exactly, and refused when the hour has fewer left. A list
 * left to download by itself takes what it can: its length when that is known
 * (`listed`), no more than the per-run `cap`, and with `upTo` only what is
 * left of the hour. The download is then held to `granted` (see `listMaxItems`).
 */
export function planListReservation(o: { picked: number; cap?: number; listed?: number }): {
  count: number;
  upTo: boolean;
} {
  if (o.picked > 0) return { count: o.picked, upTo: false };
  const most = Math.min(o.cap ?? Infinity, o.listed || Infinity);
  return { count: Number.isFinite(most) ? most : Number.MAX_SAFE_INTEGER, upTo: true };
}

/**
 * Most videos a list left to download by itself may take: the slots its
 * reservation was `granted`, or the per-run `cap` where nothing was reserved
 * (another site, or no hourly limit).
 */
export function listMaxItems(cap: number | undefined, granted: number | undefined): number | undefined {
  return granted === undefined ? cap : Math.min(granted, cap ?? granted);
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
      : `YouTube recently rate-limited this connection. Try again in ${wait}.`;
  }
  return `YouTube recently asked to slow down. Downloads are paused to protect ${sessionLabel(session)} from blocks — try again in ${wait}.`;
}

/**
 * When the cooldown that applies ends (0 for none). A download that sends browser cookies waits
 * out the account's cooldown and the connection's, whichever ends later: the cookies are the same
 * ones whether or not the login is still remembered, and the requests leave from the same address.
 */
function cooldownEnd(state: RateLimitState, cookiesConfigured: boolean): number {
  const guest = state.cooldownUntil?.guest ?? 0;
  return cookiesConfigured ? Math.max(guest, state.cooldownUntil?.account ?? 0) : guest;
}

/** Drop cooldowns that have run out. */
function clearExpiredCooldowns(state: RateLimitState, now: number): void {
  if (!state.cooldownUntil) return;
  for (const bucket of ["guest", "account"] as const) {
    const until = state.cooldownUntil[bucket];
    if (until !== undefined && until <= now) delete state.cooldownUntil[bucket];
  }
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
    const cooldownUntil = cooldownEnd(state, Boolean(spec));
    if (cooldownUntil > now) {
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

/** Where the hourly YouTube limit stands for one kind of session: for the form's status and the widget. */
export type YouTubeBudget = {
  session: YouTubeSessionKind;
  /** False when every limit is turned off (Advanced: Disable Download Limits). */
  enabled: boolean;
  /** Downloads allowed per hour; unset for no hourly limit. */
  limit?: number;
  /** Downloads counted in the last hour, with the ones running now. */
  used: number;
  /** What is left of `limit`; unset for no hourly limit. */
  remaining?: number;
  /** Minutes until the first of the hour's downloads stops counting, when none are left. */
  freeInMinutes?: number;
  /** Minutes a cooldown after a YouTube block still runs, when one is on. */
  cooldownMinutes?: number;
};

/**
 * Read where the hourly YouTube limit stands, without reserving anything or
 * waiting for the lock: a look, for the form and the widget. `cookiesFromBrowser`
 * is the browser yt-dlp would get, which decides between guest and signed in.
 */
export async function youTubeBudget(opts: { cookiesFromBrowser?: string; now?: number } = {}): Promise<YouTubeBudget> {
  const now = opts.now ?? Date.now();
  const spec = opts.cookiesFromBrowser?.trim();
  const state = await loadState();
  const session = detectYouTubeSession(spec, undefined, getRememberedSession(state, spec, now));
  if (!limitsEnabled()) return { session, enabled: false, used: 0 };
  const bucket = bucketFor(session);
  const timestamps = pruneTimestamps(state[bucket], now);
  const used = timestamps.length + reservedCount(pruneReservations(state.reservations, now), bucket);
  const limit = youtubeHourlyLimit(session);
  const remaining = limit === undefined ? undefined : Math.max(0, limit - used);
  const cooldownUntil = cooldownEnd(state, Boolean(spec));
  const minutes = (until: number) => Math.max(1, Math.ceil((until - now) / 60_000));
  return {
    session,
    enabled: true,
    limit,
    used,
    remaining,
    freeInMinutes: remaining === 0 && timestamps.length > 0 ? minutes(timestamps[0] + YOUTUBE_WINDOW_MS) : undefined,
    cooldownMinutes: cooldownUntil > now ? minutes(cooldownUntil) : undefined,
  };
}

/**
 * The budget in a few words, or `undefined` when there is nothing to say (no
 * hourly limit, and no cooldown): "12 of 30 YouTube downloads left this hour".
 */
export function youTubeBudgetLine(budget: YouTubeBudget): string | undefined {
  if (!budget.enabled) return undefined;
  if (budget.cooldownMinutes) return `YouTube downloads are paused for ${formatWaitMinutes(budget.cooldownMinutes)}`;
  if (budget.limit === undefined || budget.remaining === undefined) return undefined;
  const left = `${budget.remaining} of ${budget.limit} YouTube downloads left this hour`;
  return budget.freeInMinutes ? `${left} (more in ${formatWaitMinutes(budget.freeInMinutes)})` : left;
}

export type RateLimitCheck =
  | {
      allowed: true;
      session: YouTubeSessionKind;
      reservationId?: string;
      /** Slots reserved: `count`, or fewer when `upTo` took only what was left. Unset when nothing was reserved. */
      granted?: number;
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
      /** Unset when the hourly limit is off (0 in preferences) and only a cooldown refused. */
      limit?: number;
      used: number;
      remaining?: number;
    };

function evaluateBudget(
  state: RateLimitState,
  opts: {
    url: string;
    cookiesFromBrowser?: string;
    count?: number;
    upTo?: boolean;
    video?: Partial<Pick<Video, "formats" | "availability" | "age_limit">>;
    now: number;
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

  const limit = youtubeHourlyLimit(session);
  const activeReserved = reservedCount(reservations, bucketKey);
  const used = timestamps.length + activeReserved;
  const remaining = limit === undefined ? undefined : Math.max(0, limit - used);

  // 1. Active protective cooldown from a previous YouTube 429 / bot-check / CDN block.
  const cooldownUntil = cooldownEnd(state, Boolean(spec));
  if (cooldownUntil > now) {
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
  clearExpiredCooldowns(state, now);

  // No hourly limit (0 in preferences): only the cooldown above applies, and nothing is reserved.
  if (limit === undefined || remaining === undefined) return { allowed: true, session };

  // 2. Rolling 1-hour safety budget (including in-flight reservations).
  const wanted = Math.max(1, Math.floor(Math.min(opts.count ?? 1, Number.MAX_SAFE_INTEGER)));
  // `upTo` takes what is left of the hour (at least one, which is refused below when none is).
  const requested = opts.upTo ? Math.max(1, Math.min(wanted, remaining)) : wanted;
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
    const pickFewer = `Pick up to ${remaining} video${remaining === 1 ? "" : "s"}`;
    const message =
      requested > limit
        ? // More than a whole hour allows: waiting never makes room for it.
          `This download needs ${requested} YouTube downloads, and ${label} is allowed ${limit} an hour. ${remaining > 0 ? `${pickFewer}.` : `Try again in ${wait}, with fewer videos.`}`
        : remaining > 0
          ? `Only ${remaining} of ${limit} hourly YouTube downloads remain for ${label}. ${pickFewer}, or try again in ${wait}.`
          : session === "guest"
            ? spec
              ? `Reached the hourly limit (${limit} YouTube videos/hour). Try again in ${wait}.`
              : `Reached the hourly limit for ${label} (${limit} videos/hour). Try again in ${wait}.`
            : `Reached the hourly limit for ${label} (${limit} videos/hour), which protects your account from blocks. Try again in ${wait}.`;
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

  const reservationId = randomUUID();
  state.reservations = [
    ...reservations,
    { id: reservationId, bucket: bucketKey, count: requested, expiresAt: now + RESERVATION_TTL_MS },
  ];
  return {
    allowed: true,
    session,
    reservationId,
    granted: requested,
    limit,
    used: used + requested,
    remaining: Math.max(0, limit - (used + requested)),
  };
}

/** The reservations this process made and hasn't settled: what each holds, and the timer that renews it. */
const held = new Map<string, { bucket: SessionBucket; count: number; timer: ReturnType<typeof setInterval> }>();

function hold(id: string, bucket: SessionBucket, count: number): void {
  const since = Date.now();
  const timer = setInterval(() => {
    // Only the renewing stops: `held` keeps what the reservation was for, so its files count later.
    if (Date.now() - since > RESERVATION_MAX_HOLD_MS) clearInterval(timer);
    else void renewYouTubeReservation(id).catch(() => undefined);
  }, RESERVATION_RENEW_MS);
  // The timer alone must not keep a command alive.
  timer.unref?.();
  held.set(id, { bucket, count, timer });
}

function release(id: string): { bucket: SessionBucket; count: number } | undefined {
  const mine = held.get(id);
  if (!mine) return undefined;
  clearInterval(mine.timer);
  held.delete(id);
  return mine;
}

/**
 * Stop renewing a reservation in this process, without settling it and without marking it settled: its download was
 * paused, and it is counted once, at its real end, by whichever command settles the job then. Until a resume renews it
 * (`renewReservation`) it may expire and be dropped like any reservation nobody renews.
 */
export function releaseYouTubeHold(reservationId?: string): void {
  if (reservationId) release(reservationId);
}

/**
 * Push a running download's reservation another `RESERVATION_TTL_MS` ahead, putting it back when
 * another command already dropped it as expired. Runs on a timer from `reserveYouTubeDownload`
 * until the reservation is settled, so a download longer than the window keeps its slots.
 */
export function renewYouTubeReservation(reservationId: string, now = Date.now()): Promise<void> {
  return withStateLock(async () => {
    const mine = held.get(reservationId);
    if (!mine) return;
    const state = await loadState();
    // A background job's reservation that another command settled (it found the job finished first): this process
    // never settles it itself, so the renewing stops here instead of putting the reservation back.
    if (state.settled?.includes(reservationId)) {
      release(reservationId);
      return;
    }
    state.reservations = [
      ...pruneReservations(state.reservations, now).filter((r) => r.id !== reservationId),
      { id: reservationId, bucket: mine.bucket, count: mine.count, expiresAt: now + RESERVATION_TTL_MS },
    ];
    await saveState(state);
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
  /** Reserve what is left of the hour when that is less than `count` (see `granted`), instead of refusing. */
  upTo?: boolean;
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
    const result = evaluateBudget(state, { ...opts, now });
    await saveState(state);
    if (result.allowed && result.reservationId) {
      const made = state.reservations?.find((r) => r.id === result.reservationId);
      if (made) hold(made.id, made.bucket, made.count);
    }
    return result;
  });
}

/**
 * Release a reservation and record the exact number of downloads that actually completed
 * (`0` on immediate failure/cancel before any file saved, or `N` on success/partial playlist/mid-run Stop).
 * The files count even when the stored reservation is gone (expired and dropped by another command):
 * this process still knows which session it was for.
 */
export function settleYouTubeReservation(opts: {
  reservationId?: string;
  actualCount: number;
  now?: number;
}): Promise<void> {
  if (!opts.reservationId) return Promise.resolve();
  const now = opts.now ?? Date.now();
  const count = Math.max(0, Math.floor(opts.actualCount));
  // Stop renewing right away: a renewal queued behind this would put the reservation back.
  const mine = release(opts.reservationId);
  const id = opts.reservationId;
  return withStateLock(async () => {
    const state = await loadState();
    // A background job's reservation may have been settled already by a command that found the job finished.
    if (state.settled?.includes(id)) return;
    const existing = state.reservations ?? [];
    const bucket = existing.find((r) => r.id === id)?.bucket ?? mine?.bucket;
    state.reservations = pruneReservations(
      existing.filter((r) => r.id !== id),
      now,
    );
    if (bucket && count > 0) {
      const pruned = pruneTimestamps(state[bucket], now);
      for (let i = 0; i < count; i++) pruned.push(now);
      state[bucket] = pruned;
    }
    markReservationSettled(state, id);
    await saveState(state);
  });
}

function markReservationSettled(state: RateLimitState, id: string): void {
  state.settled = [...(state.settled ?? []).filter((s) => s !== id), id].slice(-SETTLED_KEEP);
}

/**
 * Push a job's reservation RESERVATION_TTL_MS ahead, putting it back when it was dropped as expired. For reservations
 * this process does not hold in memory: a background job's, renewed by whichever command finds the job still running.
 */
export function renewReservation(r: JobReservation, now = Date.now()): Promise<void> {
  return withStateLock(async () => {
    const state = await loadState();
    // A renewal that waited for the lock behind the job's settling must not bring the reservation back.
    if (state.settled?.includes(r.id)) return;
    state.reservations = [
      ...pruneReservations(state.reservations, now).filter((x) => x.id !== r.id),
      { id: r.id, bucket: r.bucket, count: r.count, expiresAt: now + RESERVATION_TTL_MS },
    ];
    await saveState(state);
  });
}

/**
 * Release a job's reservation and count `actualCount` downloads at `now`, the time the job finished. A reservation id
 * is counted once: a second call for the same id changes nothing. The downloads count even when the stored
 * reservation is gone (expired and dropped by another command): the job says which session it was for.
 */
export function settleReservation(r: JobReservation, actualCount: number, now = Date.now()): Promise<void> {
  const count = Math.max(0, Math.floor(actualCount));
  return withStateLock(async () => {
    const state = await loadState();
    if (state.settled?.includes(r.id)) return;
    state.reservations = (state.reservations ?? []).filter((x) => x.id !== r.id);
    if (count > 0) {
      // Only what fell out of the window before `now` is dropped. `now` may lie hours back, and pruning against it the
      // usual way would also drop the downloads counted since, as if they lay in the future.
      const cutoff = now - YOUTUBE_WINDOW_MS;
      const kept = state[r.bucket].filter((t) => t > cutoff);
      for (let i = 0; i < count; i++) kept.push(now);
      state[r.bucket] = kept.sort((a, b) => a - b);
    }
    markReservationSettled(state, r.id);
    await saveState(state);
  });
}

/**
 * True when a yt-dlp failure came from YouTube throttling, bot-checking, or
 * temporarily blocking the session/account (not a generic 403 from an outdated yt-dlp).
 */
export function isYouTubeRateLimitError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return isSiteBlock(message);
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
  /** The session the download ran as, when it is known already: used instead of detecting it again. */
  session?: YouTubeSessionKind;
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
    const session = opts.session ?? detectYouTubeSession(spec, opts.video, remembered);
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
          : `YouTube rate-limited this connection. Try again in ${wait}.`
        : `YouTube temporarily limited requests for ${sessionLabel(session)}. Downloads are paused to protect your account from blocks — try again in ${wait}.`;
    return {
      session,
      waitMinutes,
      title: "YouTube Rate Limit",
      message,
    };
  });
}
