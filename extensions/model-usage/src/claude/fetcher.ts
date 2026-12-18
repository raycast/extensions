import { execFile } from "node:child_process";
import { promisify } from "node:util";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { isRateLimitedForbidden, parseRetryAfter } from "../agents/http.ts";
import { CLAUDE_MISSING_SCOPE, CLAUDE_SIGN_IN_HINT, type ClaudeCredentials } from "./credentials.ts";
import type { ClaudeAccountIdentity, ClaudeError, ClaudeExtraUsage, ClaudeRateWindow, ClaudeUsage } from "./types.ts";

export {
  claudeKeychainService,
  dedupeClaudeAccounts,
  deriveClaudeAccountLabel,
  listClaudeOAuthAccounts,
  readClaudeAccountIdentity,
  resolveClaudeCredentialsPaths,
  validateClaudeScopes,
  type ClaudeCredentials,
  type ClaudeOAuthAccount,
  type KeychainReader,
} from "./credentials.ts";

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
/** The same endpoint, asked for claimable limit resets only. */
const RESET_GRANTS_URL = `${USAGE_URL}?cedar_ember=1&skip_spend=1`;
/** Anthropic's OAuth endpoints answer only with this beta flag. */
const OAUTH_BETA = "oauth-2025-04-20";
const TIMEOUT_MS = 10_000;
const RETRYABLE_STATUSES = new Set([500, 502, 503, 504]);

type ClaudeResult = { usage: ClaudeUsage | null; error: ClaudeError | null };

const failed = (error: ClaudeError): ClaudeResult => ({ usage: null, error });

/** Claude Code renews its own sign-in; this extension only ever reads it. */
const SIGN_IN_EXPIRED: ClaudeError = {
  type: "unauthorized",
  message: "Claude Code sign-in expired. Open Claude Code, sign in if prompted.",
  hint: CLAUDE_SIGN_IN_HINT,
};

const SIGN_IN_REJECTED: ClaudeError = {
  type: "unauthorized",
  message: "Claude rejected the sign-in. Run `claude` to sign in again.",
  hint: CLAUDE_SIGN_IN_HINT,
};

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : null;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Epoch values below 1e10 are seconds; anything larger is already milliseconds. */
function epochToMs(value: number): number {
  return Math.abs(value) < 1e10 ? value * 1000 : value;
}

/**
 * A `resets_at` as ISO. Anthropic sends ISO strings, but epoch seconds or milliseconds (as numbers
 * or digit strings) are accepted too. Null when missing or unreadable.
 */
export function parseClaudeResetsAt(value: unknown): string | null {
  let ms: number;
  if (typeof value === "number") {
    ms = epochToMs(value);
  } else if (typeof value === "string" && value.trim() !== "") {
    const text = value.trim();
    ms = /^\d+(\.\d+)?$/.test(text) ? epochToMs(Number(text)) : Date.parse(text);
  } else {
    return null;
  }
  const valid = Number.isFinite(ms) && Math.abs(ms) <= 8.64e15;
  return valid ? new Date(ms).toISOString() : null;
}

/** "45m", "3h 10m", "2d 4h" until `iso`; "now" once it has passed. */
function countdownFrom(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso) - Date.now();
  if (Number.isNaN(ms)) return null;
  if (ms <= 0) return "now";

  const minutes = Math.floor(ms / 60_000);
  const [major, majorUnit, minor, minorUnit]: [number, string, number, string] =
    minutes >= 24 * 60
      ? [Math.floor(minutes / (24 * 60)), "d", Math.floor(minutes / 60) % 24, "h"]
      : minutes >= 60
        ? [Math.floor(minutes / 60), "h", minutes % 60, "m"]
        : [minutes, "m", 0, ""];
  return minor > 0 ? `${major}${majorUnit} ${minor}${minorUnit}` : `${major}${majorUnit}`;
}

function windowFrom(usedPercent: number, resetsAt: unknown): ClaudeRateWindow {
  const left = Math.round(100 - usedPercent);
  const iso = parseClaudeResetsAt(resetsAt);
  return {
    percentageRemaining: Number.isFinite(left) ? Math.min(100, Math.max(0, left)) : 0,
    resetsIn: countdownFrom(iso),
    resetsAt: iso,
  };
}

/**
 * Extra usage, scaled from minor units (`decimal_places`, cents when absent) to major units. With
 * no positive monthly cap the spend still shows, without a limit.
 */
export function parseClaudeExtraUsage(value: unknown): ClaudeExtraUsage | null {
  const extra = asObject(value);
  if (extra?.is_enabled !== true) return null;

  const places = finiteNumber(extra.decimal_places);
  const scale = 10 ** (places !== undefined && places >= 0 && places <= 10 ? Math.floor(places) : 2);
  const toMajor = (minor: number): number => Math.round(minor) / scale;
  const cap = finiteNumber(extra.monthly_limit);
  const currency = typeof extra.currency === "string" ? extra.currency.trim() : "";

  return {
    used: toMajor(finiteNumber(extra.used_credits) ?? 0),
    limit: cap !== undefined && cap > 0 ? toMajor(cap) : null,
    currency: (currency || "USD").toUpperCase(),
  };
}

const PLAN_NAMES: [needle: string, plan: string][] = [
  ["max", "Claude Max"],
  ["pro", "Claude Pro"],
  ["team", "Claude Team"],
  ["enterprise", "Claude Enterprise"],
];

/** The plan from the subscription type, then the rate-limit tier. */
function planName(credentials: ClaudeCredentials): string {
  for (const hint of [credentials.subscriptionType, credentials.rateLimitTier]) {
    const text = (hint ?? "").toLowerCase();
    const match = PLAN_NAMES.find(([needle]) => text.includes(needle));
    if (match) return match[1];
  }
  return "Claude";
}

/** A window that is present must carry a finite utilization; a missing or null one just isn't offered. */
function hasBrokenWindow(body: JsonObject): boolean {
  return ["five_hour", "seven_day"].some((key) => {
    if (body[key] === undefined || body[key] === null) return false;
    return finiteNumber(asObject(body[key])?.utilization) === undefined;
  });
}

function topLevelWindow(value: unknown): ClaudeRateWindow | null {
  const raw = asObject(value);
  return raw && typeof raw.utilization === "number" ? windowFrom(raw.utilization, raw.resets_at) : null;
}

/**
 * Per-model weekly windows. Older responses use `seven_day_<model>` keys; newer ones list
 * `weekly_scoped` entries under `limits`, which win when both name the same model.
 */
function modelWindowsFrom(body: JsonObject): Record<string, ClaudeRateWindow> {
  const windows: Record<string, ClaudeRateWindow> = {};
  for (const [key, value] of Object.entries(body)) {
    const window = key.startsWith("seven_day_") ? topLevelWindow(value) : null;
    if (window) windows[key.slice("seven_day_".length)] = window;
  }

  const scoped = Array.isArray(body.limits) ? body.limits.map(asObject) : [];
  for (const limit of scoped) {
    if (limit?.kind !== "weekly_scoped" || typeof limit.percent !== "number") continue;
    const model = asObject(asObject(limit.scope)?.model);
    const name = model?.display_name ?? model?.id;
    if (typeof name === "string" && name) windows[name.toLowerCase()] = windowFrom(limit.percent, limit.resets_at);
  }
  return windows;
}

function usageFromBody(
  data: unknown,
  credentials: ClaudeCredentials,
  identity: ClaudeAccountIdentity | null,
): ClaudeUsage | ClaudeError {
  const body = asObject(data);
  if (!body) return { type: "parse_error", message: "Claude returned usage in an unexpected format." };
  if (hasBrokenWindow(body))
    return { type: "parse_error", message: "Claude returned a limit in an unexpected format." };

  return {
    plan: planName(credentials),
    fiveHour: topLevelWindow(body.five_hour),
    sevenDay: topLevelWindow(body.seven_day),
    modelWindows: modelWindowsFrom(body),
    extraUsage: parseClaudeExtraUsage(body.extra_usage),
    identity,
  };
}

async function errorFromResponse(response: Response): Promise<ClaudeError> {
  const { status } = response;
  if (status === 401) return SIGN_IN_EXPIRED;
  if (status === 403 && !isRateLimitedForbidden(response.headers))
    return (await response.text()).includes("user:profile") ? CLAUDE_MISSING_SCOPE : SIGN_IN_REJECTED;

  const retryAt = parseRetryAfter(response.headers.get("retry-after"));
  const comeBack = retryAt ? { retryAt } : {};
  if (status === 429 || status === 403) {
    return {
      type: "rate_limited",
      message: "Claude is limiting usage checks. Try again in a few minutes.",
      ...comeBack,
    };
  }
  if (RETRYABLE_STATUSES.has(status)) {
    return { type: "server_error", message: `Claude had a problem (HTTP ${status}). Try again later.`, ...comeBack };
  }
  return { type: "unknown", message: `HTTP ${status}: ${response.statusText}` };
}

function errorFromThrown(thrown: unknown): ClaudeError {
  const timedOut = thrown instanceof Error && (thrown.name === "AbortError" || thrown.name === "TimeoutError");
  return {
    type: "network_error",
    message: timedOut
      ? "Request timed out. Check your connection and refresh."
      : "Could not reach Claude. Check your connection and refresh.",
  };
}

function getJson(url: string, accessToken: string, extraHeaders: Record<string, string> = {}): Promise<Response> {
  return fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      "anthropic-beta": OAUTH_BETA,
      ...extraHeaders,
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** Sent with the limit-reset read when no installed CLI reports a version; older ones count as ineligible. */
const FALLBACK_CLI_VERSION = "2.1.332";

const run = promisify(execFile);
let installedCliVersion: Promise<string> | undefined;

/** Asked once per process, since running the CLI can block for a few seconds. */
function claudeCliVersion(): Promise<string> {
  installedCliVersion ??= detectCliVersion();
  return installedCliVersion;
}

async function detectCliVersion(): Promise<string> {
  const installs = [path.join(os.homedir(), ".local/bin/claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude"];
  for (const binary of installs) {
    const version = await versionOf(binary);
    if (version) return version;
  }
  return FALLBACK_CLI_VERSION;
}

async function versionOf(binary: string): Promise<string | null> {
  if (!fs.existsSync(binary)) return null;
  try {
    const { stdout: printed } = await run(binary, ["--version"], { encoding: "utf8", timeout: 3000 });
    return /\d+\.\d+\.\d+/.exec(printed)?.[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * One expiry (ISO, ascending) per claimable limit reset in a `cedar_ember` response: a grant with
 * three resets left contributes three entries. Empty when the account isn't eligible; null when the
 * block is missing or malformed. Grants that have ended or have no resets left are skipped.
 */
export function parseClaudeResetGrants(data: unknown, now: number = Date.now()): string[] | null {
  const block = asObject(asObject(data)?.cedar_ember);
  if (!block) return null;
  if (block.eligible !== true) return [];
  if (!Array.isArray(block.grants)) return null;

  const expiries: string[] = [];
  for (const entry of block.grants) {
    const grant = asObject(entry);
    const left = finiteNumber(grant?.resets_left);
    if (!grant || typeof grant.id !== "string" || left === undefined) return null;

    const endsAt = typeof grant.ends_at === "string" ? Date.parse(grant.ends_at) : Number.NaN;
    if (left < 1 || !(endsAt > now)) continue;
    const iso = new Date(endsAt).toISOString();
    expiries.push(...Array.from({ length: Math.floor(left) }, () => iso));
  }
  return expiries.sort();
}

/** The reset grants, or undefined on any failure: they're a nice-to-have, never an error. */
async function readResetGrants(accessToken: string): Promise<string[] | undefined> {
  try {
    // Anthropic reports resets only to Claude Code clients.
    const response = await getJson(RESET_GRANTS_URL, accessToken, {
      "User-Agent": `claude-cli/${await claudeCliVersion()} (external, cli)`,
    });
    return response.ok ? (parseClaudeResetGrants(await response.json()) ?? undefined) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Usage for one sign-in: a single request, plus the limit-reset read when `readLimitResets` is set
 * (that one is heavily rate-limited, so callers ask at most hourly). An expired or rejected token is
 * reported as such; it is never refreshed here.
 */
export async function fetchClaudeUsage(
  credentials: ClaudeCredentials,
  identity: ClaudeAccountIdentity | null = null,
  options: { readLimitResets?: boolean } = {},
): Promise<ClaudeResult> {
  const { accessToken, expiresAt } = credentials;
  if (expiresAt !== undefined && Date.now() >= expiresAt) return failed(SIGN_IN_EXPIRED);

  let body: unknown;
  try {
    const response = await getJson(USAGE_URL, accessToken);
    if (!response.ok) return failed(await errorFromResponse(response));
    body = await response.json();
  } catch (thrown) {
    return failed(errorFromThrown(thrown));
  }

  const usage = usageFromBody(body, credentials, identity);
  if ("type" in usage) return failed(usage);

  if (options.readLimitResets) {
    const limitResets = await readResetGrants(accessToken);
    if (limitResets) usage.limitResets = limitResets;
  }
  return { usage, error: null };
}
