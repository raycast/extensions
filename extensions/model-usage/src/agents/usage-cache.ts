import { createHash } from "node:crypto";
import type { UsageCardRow } from "./usage-card.ts";

/** Model Usage display snapshot. Incompatible changes require a new cache namespace in hooks.ts. */
export interface CachedUsagePayload<TUsage, TError> {
  insights?: UsageCardRow[];
  credentialStatus?: "unverified";
  /** The provider's own CLI reported this usage, so it belongs to whoever is signed in there. */
  accountVerified?: boolean;
  usage: TUsage | null;
  error: TError | null;
  /** Epoch millis of the fetch that produced this payload. */
  timestamp: number;
  /** Hash of the auth material used for the fetch; a change invalidates the payload. */
  authHash: string;
  /** A rate limit or network error that kept these earlier numbers. */
  heldBack?: { type: string; message: string };
}

export function hashAuthKey(material: string): string {
  return createHash("sha256").update(material).digest("hex");
}

/** Keep Model Usage's newline-delimited digest without building a string containing every token. */
export function hashAccountAuthKeys<T extends { token: string }>(
  accounts: readonly T[],
  identify: (account: T) => string = ({ token }) => token,
): string {
  const digest = createHash("sha256");
  for (const [index, account] of accounts.entries()) {
    if (index > 0) digest.update("\n");
    digest.update(identify(account));
  }
  return digest.digest("hex");
}

/** Check the shared fields without making assumptions about each provider's usage data. */
function isSnapshot(value: unknown): value is CachedUsagePayload<unknown, unknown> {
  if (!value || typeof value !== "object") return false;
  return (
    "timestamp" in value &&
    typeof value.timestamp === "number" &&
    Number.isFinite(value.timestamp) &&
    value.timestamp >= 0 &&
    "authHash" in value &&
    typeof value.authHash === "string" &&
    "usage" in value &&
    "error" in value
  );
}

export function parseCachedPayload<TUsage, TError>(
  raw: string | undefined,
): CachedUsagePayload<TUsage, TError> | undefined {
  if (!raw) return undefined;
  try {
    const snapshot: unknown = JSON.parse(raw);
    if (isSnapshot(snapshot)) return snapshot as CachedUsagePayload<TUsage, TError>;
  } catch {
    // JSON parse errors can include private account data.
    console.error("Model Usage ignored a malformed cache entry.");
  }
  return undefined;
}

/** Only a successful reading for the current sign-in can skip a provider check. */
export function isPayloadFresh(
  { usage, error, authHash, timestamp }: CachedUsagePayload<unknown, unknown>,
  nowMs: number,
  ttlMs: number,
  currentAuthHash: string,
): boolean {
  const age = nowMs - timestamp;
  return authHash === currentAuthHash && usage !== null && error === null && age >= 0 && age < ttlMs;
}

/** Failures that say nothing about the account: the last good numbers still stand. */
const PASSING_FAILURES = new Set(["rate_limited", "network_error", "server_error"]);

/** A rate limit or network blip: worth waiting out, with the earlier numbers still shown. */
export function isPassingFailure(error: { type: string } | null | undefined): boolean {
  return Boolean(error && PASSING_FAILURES.has(error.type));
}

function payloadErrorTypes(payload: { usage: unknown; error: unknown }): string[] {
  const rows = Array.isArray(payload.usage) ? (payload.usage as { error?: unknown }[]) : [];
  return [payload.error, ...rows.map((row) => row?.error)]
    .map((error) => (error as { type?: string } | null | undefined)?.type)
    .filter((type): type is string => Boolean(type));
}

/** A failure the user should see and act on, like an expired sign-in; not "not set up" and not a passing blip. */
export function hasLastingFailure(payload: { usage: unknown; error: unknown }): boolean {
  return payloadErrorTypes(payload).some((type) => type !== "not_configured" && !PASSING_FAILURES.has(type));
}

export interface RefreshOutcome {
  /** A failure worth reporting; an agent that isn't set up has none. */
  error?: { type: string; message: string };
  /** A rate limit or network error that kept earlier numbers, fetched at `since`. */
  heldBack?: { type: string; message: string; since: number };
  /** Still not set up: no sign-in or key was found. */
  notConfigured?: boolean;
}

/** What a manual refresh of one agent found, for the toast that follows it. */
export function refreshOutcome(
  payload:
    { usage: unknown; error: unknown; timestamp: number; heldBack?: { type: string; message: string } } | undefined,
): RefreshOutcome {
  if (!payload) return {};
  type Failure = { type: string; message: string } | null | undefined;
  const reportable = (error: Failure) => (error && error.type !== "not_configured" ? error : undefined);
  const rows = Array.isArray(payload.usage)
    ? (payload.usage as { error?: Failure; heldBack?: Failure; fetchedAt?: number }[])
    : [];
  const error = reportable(payload.error as Failure) ?? rows.map((row) => reportable(row.error)).find(Boolean);
  if (error) return { error: { type: error.type, message: error.message } };
  const isSetupMissing = (failure: Failure) => failure?.type === "not_configured";
  if (isSetupMissing(payload.error as Failure) || (rows.length > 0 && rows.every((row) => isSetupMissing(row.error)))) {
    return { notConfigured: true };
  }
  const heldRow = rows.find((row) => row.heldBack);
  const held = payload.heldBack ?? heldRow?.heldBack;
  return held
    ? { heldBack: { type: held.type, message: held.message, since: heldRow?.fetchedAt ?? payload.timestamp } }
    : {};
}

/** Someone looking reads the cache until an explicit refresh; scheduled runs refetch once it is an interval old. */
export function cacheReadTtl(refreshIntervalMs: number, background: boolean): number {
  if (!background) return Infinity;
  return Number.isFinite(refreshIntervalMs) && refreshIntervalMs >= 60_000 ? refreshIntervalMs : 60_000;
}

/**
 * The last check of one agent (or one agent's accounts), kept in the `-attempt` cache key. Holds no
 * secrets: when it ran, how many checks in a row have failed, and when the provider asked us back.
 */
export interface CheckAttempt {
  at: number;
  failures: number;
  retryAt?: number;
  /** The sign-in the failures belong to: a new sign-in starts over. */
  authHash?: string;
}

const BACKOFF_BASE_MS = 5 * 60_000;
const BACKOFF_MAX_MS = 60 * 60_000;

/** Older versions stored only the time of the last check. */
export function parseAttempt(raw: string | undefined): CheckAttempt | undefined {
  if (!raw) return undefined;
  if (/^\d+$/.test(raw)) return { at: Number(raw), failures: 0 };
  try {
    const parsed = JSON.parse(raw) as Partial<CheckAttempt>;
    if (typeof parsed.at !== "number" || !Number.isFinite(parsed.at)) return undefined;
    return {
      at: parsed.at,
      failures: typeof parsed.failures === "number" && parsed.failures > 0 ? parsed.failures : 0,
      ...(typeof parsed.retryAt === "number" ? { retryAt: parsed.retryAt } : {}),
      ...(typeof parsed.authHash === "string" ? { authHash: parsed.authHash } : {}),
    };
  } catch {
    return undefined;
  }
}

/**
 * When a scheduled check may run again: one interval after the last, stretched after failures in a
 * row (5 minutes, doubling up to an hour), and never before the time the provider asked for.
 */
export function nextCheckAt(attempt: CheckAttempt, intervalMs: number): number {
  const backoff = attempt.failures > 0 ? Math.min(BACKOFF_BASE_MS * 2 ** (attempt.failures - 1), BACKOFF_MAX_MS) : 0;
  return Math.max(attempt.at + Math.max(intervalMs, backoff), attempt.retryAt ?? 0);
}

function payloadErrors(payload: { usage: unknown; error: unknown }): { type?: string; retryAt?: unknown }[] {
  const rows = Array.isArray(payload.usage) ? (payload.usage as { error?: unknown }[]) : [];
  return [payload.error, ...rows.map((row) => row?.error)].filter(Boolean) as { type?: string; retryAt?: unknown }[];
}

/** The check's outcome, for the next attempt record. Agents that aren't set up made no request. */
export function recordAttempt(
  previous: CheckAttempt | undefined,
  payload: { usage: unknown; error: unknown },
  authHash: string,
  now: number,
): CheckAttempt {
  const errors = payloadErrors(payload).filter((error) => error.type !== "not_configured");
  const retryAt = Math.max(0, ...errors.map((error) => (typeof error.retryAt === "number" ? error.retryAt : 0)));
  const priorFailures = previous?.authHash === authHash ? previous.failures : 0;
  return {
    at: now,
    failures: errors.length > 0 ? priorFailures + 1 : 0,
    ...(retryAt > now ? { retryAt } : {}),
    authHash,
  };
}
