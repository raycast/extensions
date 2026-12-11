import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * Claude Code stores its claude.ai OAuth login in the macOS keychain under this service name
 * (or, on some setups, in ~/.claude/.credentials.json). We only ever *read* it: refreshing the
 * token here would rotate the refresh token out from under Claude Code.
 */
const KEYCHAIN_SERVICE = "Claude Code-credentials";
const CREDENTIALS_FILE = join(homedir(), ".claude", ".credentials.json");
const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
/** Claude Code saves its last usage response here (`cachedUsageUtilization`) whenever it fetches one. */
const CLAUDE_CODE_STATE_FILE = join(homedir(), ".claude.json");
/** A saved response younger than this is used as is, without calling the API. */
const FRESH_CACHE_MS = 5 * 60_000;
/** When the API is unavailable or rate-limiting, a saved response up to this old is shown, faded. */
const FALLBACK_CACHE_MS = 24 * 60 * 60_000;

export const USAGE_PAGE_URL = "https://claude.ai/settings/usage";

export type ErrorKind = "not-signed-in" | "expired" | "network" | "rate-limited" | "unknown";

export class UsageError extends Error {
  constructor(
    readonly kind: ErrorKind,
    message: string,
  ) {
    super(message);
  }
}

type RawWindow = { utilization: number | null; utilization_precise?: number | null; resets_at: string | null } | null;

type RawScope = string | { [key: string]: unknown } | null;

type RawLimit = {
  kind: string;
  group?: string | null;
  percent: number;
  percent_precise?: number | null;
  severity?: string | null;
  resets_at: string | null;
  /** On `weekly_scoped` rows: the model or surface the limit is for, with the server's display label. */
  scope?: RawScope;
  is_active?: boolean;
};

type RawUsage = {
  five_hour?: RawWindow;
  seven_day?: RawWindow;
  seven_day_opus?: RawWindow;
  seven_day_sonnet?: RawWindow;
  limits?: RawLimit[] | null;
  meter?: { show_from?: number; warning?: number; critical?: number } | null;
  seven_day_breakdown?: {
    as_of: string;
    rows: { key: string; display_name: string; percent: number; percent_of_limit: number }[];
  } | null;
};

export type Severity = "normal" | "warning" | "critical";

export type Limit = {
  id: string;
  title: string;
  /** 0–100 */
  percent: number;
  resetsAt: string | null;
  severity: Severity;
  isActive: boolean;
};

export type BreakdownRow = { key: string; title: string; percentOfLimit: number; shareOfUsage: number };

export type Usage = {
  fetchedAt: string;
  /** True when the numbers are an older saved copy shown because the API couldn't be reached. */
  isFallback: boolean;
  plan: string | null;
  limits: Limit[];
  breakdown: BreakdownRow[];
};

type Credentials = { accessToken: string; expiresAt?: number; subscriptionType?: string };

async function readCredentials(): Promise<Credentials> {
  let raw: string | undefined;
  try {
    const { stdout } = await execFileAsync("/usr/bin/security", [
      "find-generic-password",
      "-s",
      KEYCHAIN_SERVICE,
      "-w",
    ]);
    raw = stdout.trim();
  } catch {
    try {
      raw = await readFile(CREDENTIALS_FILE, "utf8");
    } catch {
      raw = undefined;
    }
  }
  if (!raw) {
    throw new UsageError("not-signed-in", "Sign in to Claude Code (run `claude`) to see usage");
  }

  let parsed: { claudeAiOauth?: Credentials };
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new UsageError("not-signed-in", "Couldn't read Claude Code credentials");
  }
  const creds = parsed.claudeAiOauth;
  if (!creds?.accessToken) {
    throw new UsageError("not-signed-in", "Claude Code isn't signed in with a Claude account");
  }
  return creds;
}

/**
 * Rows are classified by `kind`: `session` (the 5-hour window), `weekly_all` (the 7-day window) and
 * `weekly_scoped` (a 7-day limit on one model or surface). Model names are never hardcoded: a scoped
 * row is titled with the label the server sends, so new models show up without an update.
 */
const KIND_TITLES: Record<string, string> = {
  session: "5-Hour",
  weekly_all: "7-Day",
};

function scopeKey(scope: RawScope | undefined): string | null {
  if (!scope) return null;
  if (typeof scope === "string") return scope;
  for (const field of ["id", "key", "model", "name", "display_name", "label"]) {
    if (typeof scope[field] === "string") return scope[field] as string;
  }
  return null;
}

function scopeLabel(scope: RawScope | undefined): string | null {
  if (!scope) return null;
  if (typeof scope === "string") return humanize(scope);
  for (const field of ["display_name", "display_label", "label", "name", "model"]) {
    if (typeof scope[field] === "string") return scope[field] as string;
  }
  return null;
}

function humanize(text: string): string {
  return text
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function titleFor(kind: string, scope: RawScope | undefined): string {
  if (KIND_TITLES[kind]) return KIND_TITLES[kind];
  const label = scopeLabel(scope);
  if (kind.startsWith("weekly")) return label ? `7-Day ${label}` : "7-Day (other)";
  return label ? `${humanize(kind)} ${label}` : humanize(kind);
}

function severityFor(percent: number, reported: string | null | undefined, meter: RawUsage["meter"]): Severity {
  if (reported === "warning" || reported === "critical") return reported;
  if (percent >= (meter?.critical ?? 90)) return "critical";
  if (percent >= (meter?.warning ?? 75)) return "warning";
  return "normal";
}

function normalize(raw: RawUsage, plan: string | null, fetchedAt: string, isFallback = false): Usage {
  let limits: Limit[];

  if (raw.limits && raw.limits.length > 0) {
    limits = raw.limits.map((limit) => {
      const percent = limit.percent_precise ?? limit.percent;
      return {
        id: scopeKey(limit.scope) ? `${limit.kind}:${scopeKey(limit.scope)}` : limit.kind,
        title: titleFor(limit.kind, limit.scope),
        percent,
        resetsAt: limit.resets_at,
        severity: severityFor(percent, limit.severity, raw.meter),
        isActive: limit.is_active ?? false,
      };
    });
  } else {
    // Older response shape: one field per window. These are the API's own field names, kept only for
    // responses without `limits`; current responses list every limit, any model's included, in `limits`.
    const windows: [string, string, RawWindow | undefined][] = [
      ["session", "5-Hour", raw.five_hour],
      ["weekly_all", "7-Day", raw.seven_day],
      ["weekly_opus", "7-Day Opus", raw.seven_day_opus],
      ["weekly_sonnet", "7-Day Sonnet", raw.seven_day_sonnet],
    ];
    limits = windows
      .filter((entry): entry is [string, string, NonNullable<RawWindow>] => entry[2]?.utilization != null)
      .map(([id, title, window]) => {
        const percent = window.utilization_precise ?? window.utilization ?? 0;
        return {
          id,
          title,
          percent,
          resetsAt: window.resets_at,
          severity: severityFor(percent, null, raw.meter),
          isActive: false,
        };
      });
  }

  // Session first, then weekly, then anything model- or product-scoped.
  const order = (id: string) => (id.startsWith("session") ? 0 : id.startsWith("weekly_all") ? 1 : 2);
  limits.sort((a, b) => order(a.id) - order(b.id));

  const breakdown = (raw.seven_day_breakdown?.rows ?? [])
    .map((row) => ({
      key: row.key,
      title: row.display_name,
      percentOfLimit: row.percent_of_limit,
      shareOfUsage: row.percent,
    }))
    .sort((a, b) => b.shareOfUsage - a.shareOfUsage);

  return { fetchedAt, isFallback, plan, limits, breakdown };
}

type SavedUsage = { raw: RawUsage; fetchedAtMs: number };

/** Claude Code's last usage response for the signed-in account, if it saved one. */
async function readSavedUsage(): Promise<SavedUsage | null> {
  try {
    const state = JSON.parse(await readFile(CLAUDE_CODE_STATE_FILE, "utf8"));
    const saved = state?.cachedUsageUtilization;
    if (!saved?.utilization || typeof saved.fetchedAtMs !== "number") return null;
    // Don't show another account's numbers after switching logins.
    const account = state?.oauthAccount?.accountUuid;
    if (account && saved.accountUuid && account !== saved.accountUuid) return null;
    return { raw: saved.utilization as RawUsage, fetchedAtMs: saved.fetchedAtMs };
  } catch {
    return null;
  }
}

export async function fetchUsage(): Promise<Usage> {
  const creds = await readCredentials();
  const plan = creds.subscriptionType ?? null;
  const saved = await readSavedUsage();
  const savedAge = saved ? Date.now() - saved.fetchedAtMs : Infinity;

  // Claude Code refreshes this while you use it, so a recent copy saves an API call.
  if (saved && savedAge < FRESH_CACHE_MS) {
    return normalize(saved.raw, plan, new Date(saved.fetchedAtMs).toISOString());
  }

  const fallback = (error: UsageError): Usage => {
    if (saved && savedAge < FALLBACK_CACHE_MS) {
      return normalize(saved.raw, plan, new Date(saved.fetchedAtMs).toISOString(), true);
    }
    throw error;
  };

  let response: Response;
  try {
    response = await fetch(USAGE_URL, {
      headers: {
        Authorization: `Bearer ${creds.accessToken}`,
        "anthropic-beta": "oauth-2025-04-20",
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return fallback(new UsageError("network", "Couldn't reach Claude. Check your connection."));
  }

  if (response.status === 401 || response.status === 403) {
    throw new UsageError("expired", "Claude login expired. Run `claude` once to refresh it.");
  }
  if (response.status === 429) {
    return fallback(new UsageError("rate-limited", "Claude is limiting usage checks. Trying again shortly."));
  }
  if (!response.ok) {
    return fallback(new UsageError("unknown", `Claude returned ${response.status}`));
  }

  const raw = (await response.json()) as RawUsage;
  return normalize(raw, plan, new Date().toISOString());
}

export function formatResetsIn(resetsAt: string | null, now = Date.now()): string | undefined {
  if (!resetsAt) return undefined;
  const ms = new Date(resetsAt).getTime() - now;
  if (Number.isNaN(ms)) return undefined;
  if (ms <= 0) return "Resetting now";

  const minutes = Math.ceil(ms / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;

  if (days > 0) return `Resets in ${days}d ${hours}h`;
  if (hours > 0) return `Resets in ${hours}h ${mins}m`;
  return `Resets in ${mins}m`;
}

export function formatResetTime(resetsAt: string | null): string | undefined {
  if (!resetsAt) return undefined;
  const date = new Date(resetsAt);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** "max" -> "Max", for messages like "Your Max plan…". Null when Claude Code didn't record a plan. */
export function planName(plan: string | null): string | null {
  return plan ? humanize(plan) : null;
}

/** Some plans have no 5-hour or 7-day limit at all; the cards say so instead of looking broken. */
export function noLimitsMessage(usage: Usage, which: string): string {
  const name = planName(usage.plan);
  return `${name ? `Your ${name} plan` : "Your plan"} doesn't have ${which}`;
}

export function hasWeeklyLimit(usage: Usage): boolean {
  return usage.limits.some((limit) => limit.id.startsWith("weekly"));
}

export function formatPercent(percent: number): string {
  return `${Math.round(percent)}%`;
}

export function summarize(usage: Usage): string {
  return usage.limits
    .map((limit) => {
      const reset = formatResetsIn(limit.resetsAt);
      return `${limit.title}: ${formatPercent(limit.percent)}${reset ? ` (${reset.toLowerCase()})` : ""}`;
    })
    .join("\n");
}
