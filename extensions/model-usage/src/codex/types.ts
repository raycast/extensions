/**
 * When a window refills: `resetsInSeconds` as counted at fetch time, and `resetsAt` (epoch ms) so a
 * cached result keeps counting down. Prefer `codexResetsIn`, which counts from now.
 */
type CodexWindowReset = { resetsInSeconds?: number; resetsAt?: number };

/** One Codex rate-limit window: what's left, and its length (e.g. 18000 for five hours). */
export type CodexRateLimitWindow = { percentageRemaining: number; limitWindowSeconds: number } & CodexWindowReset;

/** Seconds until the window resets, measured from `now` rather than from when it was fetched. */
export function codexResetsIn(window: CodexRateLimitWindow, now: number = Date.now()): number {
  if (window.resetsAt === undefined) return window.resetsInSeconds ?? Number.NaN;
  return Math.max(0, Math.floor((window.resetsAt - now) / 1000));
}

/** A separately metered limit, e.g. a specific model, with its own windows. */
export type CodexAdditionalRateLimit = { name: string; meteredFeature?: string; windows: CodexRateLimitWindow[] };

/** Tokens per UTC day, summed into the totals the card shows. */
export type CodexTokenHistory = {
  /** The UTC day (YYYY-MM-DD) these totals were read on; `today` refers to it. */
  day: string;
  today: number;
  yesterday: number;
  last30Days: number;
  daily?: Record<string, number>;
};

/** Manual limit resets: how many are available and when each expires (ISO, soonest first). */
type CodexResetCredits = { availableCount: number | null; expiresAtList: string[] };

type CodexCredits = { hasCredits: boolean; unlimited: boolean; balance: string };

/** The main windows; a plan reports any subset of them. */
type CodexMainWindows = Partial<Record<"fiveHourLimit" | "weeklyLimit" | "codeReviewLimit", CodexRateLimitWindow>>;

/** Who is signed in: the email from the access token's profile claim, the name from the ChatGPT profile. */
type CodexSignedInAs = { email?: string; displayName?: string };

export type CodexUsage = CodexMainWindows &
  CodexSignedInAs & {
    /** The plan, e.g. "Pro 20x". */
    account: string;
    tokenHistory?: CodexTokenHistory;
    /** Separately metered limits, e.g. for one model. */
    additionalRateLimits?: CodexAdditionalRateLimit[];
    credits: CodexCredits;
    resetCredits?: CodexResetCredits;
  };

export type CodexErrorType =
  "not_configured" | "unauthorized" | "network_error" | "rate_limited" | "server_error" | "parse_error" | "unknown";

export type CodexError = {
  type: CodexErrorType;
  message: string;
  /** Epoch ms the provider asked us to wait until. */
  retryAt?: number;
  /** A muted line under the message on the card, e.g. what to do next. */
  hint?: string;
};
