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

export const USAGE_PAGE_URL = "https://claude.ai/settings/usage";

export type ErrorKind = "not-signed-in" | "expired" | "network" | "unknown";

export class UsageError extends Error {
  constructor(
    readonly kind: ErrorKind,
    message: string,
  ) {
    super(message);
  }
}

type RawWindow = { utilization: number | null; utilization_precise?: number | null; resets_at: string | null } | null;

type RawLimit = {
  kind: string;
  group?: string | null;
  percent: number;
  percent_precise?: number | null;
  severity?: string | null;
  resets_at: string | null;
  scope?: string | null;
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

const LIMIT_TITLES: Record<string, string> = {
  session: "5-Hour",
  weekly_all: "7-Day",
  weekly_opus: "7-Day Opus",
  weekly_sonnet: "7-Day Sonnet",
  weekly_cowork: "7-Day Cowork",
};

function titleForKind(kind: string): string {
  return (
    LIMIT_TITLES[kind] ??
    kind
      .split("_")
      .map((word) => (word === "all" ? "" : word.charAt(0).toUpperCase() + word.slice(1)))
      .filter(Boolean)
      .join(" ")
  );
}

function severityFor(percent: number, reported: string | null | undefined, meter: RawUsage["meter"]): Severity {
  if (reported === "warning" || reported === "critical") return reported;
  if (percent >= (meter?.critical ?? 90)) return "critical";
  if (percent >= (meter?.warning ?? 75)) return "warning";
  return "normal";
}

function normalize(raw: RawUsage, plan: string | null): Usage {
  let limits: Limit[];

  if (raw.limits && raw.limits.length > 0) {
    limits = raw.limits.map((limit) => {
      const percent = limit.percent_precise ?? limit.percent;
      return {
        id: limit.scope ? `${limit.kind}:${limit.scope}` : limit.kind,
        title: titleForKind(limit.kind),
        percent,
        resetsAt: limit.resets_at,
        severity: severityFor(percent, limit.severity, raw.meter),
        isActive: limit.is_active ?? false,
      };
    });
  } else {
    // Older response shape: individual windows only.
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

  return { fetchedAt: new Date().toISOString(), plan, limits, breakdown };
}

export async function fetchUsage(): Promise<Usage> {
  const creds = await readCredentials();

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
    throw new UsageError("network", "Couldn't reach Claude. Check your connection.");
  }

  if (response.status === 401 || response.status === 403) {
    throw new UsageError("expired", "Claude login expired. Run `claude` once to refresh it.");
  }
  if (!response.ok) {
    throw new UsageError("unknown", `Claude returned ${response.status}`);
  }

  const raw = (await response.json()) as RawUsage;
  return normalize(raw, creds.subscriptionType ?? null);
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
  if (!plan) return null;
  return plan
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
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
