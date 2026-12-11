import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rmdir, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * The extension never touches credentials. Claude Code saves its last usage response in
 * ~/.claude.json (`cachedUsageUtilization`); we read that, and when it's old we ask Claude Code to
 * refresh it by running its `/usage` command, which costs nothing and makes no model request.
 */
const CLAUDE_CODE_STATE_FILE = join(homedir(), ".claude.json");
/** A saved reading younger than this is shown as is; older, we ask Claude Code for a new one. */
const FRESH_MS = 5 * 60_000;
/** Ask Claude Code at most this often, since it may keep its last reading for a while anyway. */
const MIN_REFRESH_INTERVAL_MS = 5 * 60_000;
/** Readings older than this are faded as out of date. */
const STALE_MS = 15 * 60_000;
/** Shared by both widgets so only one refresh runs at a time. */
const REFRESH_LOCK = join(tmpdir(), "raycast-claude-usage-refresh.lock");
const LAST_REFRESH_STAMP = join(tmpdir(), "raycast-claude-usage-last-refresh");
const CLAUDE_BINARIES = [
  join(homedir(), ".local", "bin", "claude"),
  join(homedir(), ".claude", "local", "claude"),
  "/opt/homebrew/bin/claude",
  "/usr/local/bin/claude",
];

export const USAGE_PAGE_URL = "https://claude.ai/settings/usage";

export type ErrorKind = "not-installed" | "not-signed-in" | "unknown";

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
  /** True when the reading is old enough to fade, because refreshes haven't gone through. */
  isFallback: boolean;
  plan: string | null;
  limits: Limit[];
  breakdown: BreakdownRow[];
  /** False when the response had no breakdown at all, as opposed to an empty one. */
  hasBreakdown: boolean;
};

/**
 * Rows are classified by `kind`: `session` (the 5-hour window), `weekly_all` (the 7-day window) and
 * `weekly_scoped` (a 7-day limit on one model or surface). Model names are never hardcoded: a scoped
 * row is titled with the label the server sends, so new models show up without an update.
 */
const KIND_TITLES: Record<string, string> = {
  session: "5-Hour",
  weekly_all: "7-Day",
};

type ScopeParts = { key: string | null; label: string | null };

function pick(value: unknown, fields: string[]): string | null {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return null;
  for (const field of fields) {
    const found = (value as Record<string, unknown>)[field];
    if (typeof found === "string" && found) return found;
  }
  return null;
}

/**
 * A scoped row's `scope` names a model (`model: { id, display_name }`) and/or a surface
 * (`surface: "..."`). Older or simpler responses may send a plain string.
 */
function parseScope(scope: RawScope | undefined): ScopeParts {
  if (!scope) return { key: null, label: null };
  if (typeof scope === "string") return { key: scope, label: humanize(scope) };
  const model = scope.model;
  const modelKey = pick(model, ["id", "name", "display_name"]);
  const modelLabel = pick(model, ["display_name", "name", "id"]);
  const surface = pick(scope.surface, ["id", "name", "display_name"]);
  const surfaceLabel = pick(scope.surface, ["display_name", "name", "id"]);
  const fallbackKey = pick(scope, ["id", "key", "name", "display_name", "label"]);
  const fallbackLabel = pick(scope, ["display_name", "display_label", "label", "name"]);
  const key = [modelKey, surface].filter(Boolean).join("/") || fallbackKey;
  const labelParts = [modelLabel, surfaceLabel && humanize(surfaceLabel)].filter(Boolean);
  return { key, label: labelParts.length ? labelParts.join(" · ") : fallbackLabel };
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
  const label = parseScope(scope).label;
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
  const ids = new Set<string>();
  const limits: Limit[] = (raw.limits ?? []).flatMap((limit): Limit[] => {
    const percent = limit.percent_precise ?? limit.percent;
    const key = parseScope(limit.scope).key;
    // Item ids must be stable, so a scoped row we can't identify is skipped, as is a repeat.
    if (limit.scope && !key) return [];
    const id = key ? `${limit.kind}:${key}` : limit.kind;
    if (ids.has(id)) return [];
    ids.add(id);
    return [
      {
        id,
        title: titleFor(limit.kind, limit.scope),
        percent,
        resetsAt: limit.resets_at,
        severity: severityFor(percent, limit.severity, raw.meter),
        isActive: limit.is_active ?? false,
      },
    ];
  });

  // The flat per-window fields are the older shape, and some accounts get both shapes at once (a
  // model's 7-day limit only in `seven_day_opus`, say). Add any window `limits` doesn't already carry.
  const flat: [string, string, RawWindow | undefined][] = [
    ["session", "5-Hour", raw.five_hour],
    ["weekly_all", "7-Day", raw.seven_day],
    ["weekly_scoped:opus", "7-Day Opus", raw.seven_day_opus],
    ["weekly_scoped:sonnet", "7-Day Sonnet", raw.seven_day_sonnet],
  ];
  const seen = new Set(limits.map((limit) => limit.title.toLowerCase()));
  for (const [id, title, window] of flat) {
    if (window?.utilization == null || seen.has(title.toLowerCase())) continue;
    const percent = window.utilization_precise ?? window.utilization;
    limits.push({
      id,
      title,
      percent,
      resetsAt: window.resets_at,
      severity: severityFor(percent, null, raw.meter),
      isActive: false,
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

  return { fetchedAt, isFallback, plan, limits, breakdown, hasBreakdown: Boolean(raw.seven_day_breakdown) };
}

type SavedUsage = { raw: RawUsage | null; fetchedAtMs: number; plan: string | null; signedIn: boolean };

async function readSavedUsage(): Promise<SavedUsage> {
  let state: {
    oauthAccount?: { accountUuid?: string; organizationType?: string } | null;
    cachedUsageUtilization?: { utilization?: RawUsage; fetchedAtMs?: number; accountUuid?: string } | null;
  };
  try {
    state = JSON.parse(await readFile(CLAUDE_CODE_STATE_FILE, "utf8"));
  } catch {
    return { raw: null, fetchedAtMs: 0, plan: null, signedIn: false };
  }
  const account = state.oauthAccount;
  const saved = state.cachedUsageUtilization;
  const plan = account?.organizationType?.replace(/^claude_/, "") ?? null;
  // Don't show another account's numbers after switching logins.
  const sameAccount = !account?.accountUuid || !saved?.accountUuid || saved.accountUuid === account.accountUuid;
  if (!saved?.utilization || typeof saved.fetchedAtMs !== "number" || !sameAccount) {
    return { raw: null, fetchedAtMs: 0, plan, signedIn: Boolean(account) };
  }
  return { raw: saved.utilization, fetchedAtMs: saved.fetchedAtMs, plan, signedIn: Boolean(account) };
}

function findClaude(): string | null {
  return CLAUDE_BINARIES.find((path) => existsSync(path)) ?? null;
}

/** Runs Claude Code's `/usage`, which fetches usage with Claude Code's own sign-in and saves it. */
async function refreshThroughClaudeCode(claude: string): Promise<void> {
  const last = await stat(LAST_REFRESH_STAMP).catch(() => null);
  if (last && Date.now() - last.mtimeMs < MIN_REFRESH_INTERVAL_MS) return;
  try {
    await mkdir(REFRESH_LOCK);
  } catch {
    // Another widget is refreshing. Break a lock left behind by a crash.
    const lock = await stat(REFRESH_LOCK).catch(() => null);
    if (lock && Date.now() - lock.mtimeMs > 2 * 60_000) await rmdir(REFRESH_LOCK).catch(() => undefined);
    return;
  }
  try {
    await writeFile(LAST_REFRESH_STAMP, "");
    await execFileAsync(
      claude,
      ["-p", "/usage", "--no-session-persistence", "--strict-mcp-config", "--output-format", "json"],
      {
        cwd: tmpdir(),
        // Raycast stops a widget run after 30s; leave time to show the saved reading instead.
        timeout: 20_000,
        env: { ...process.env, PATH: `${process.env.PATH ?? ""}:/opt/homebrew/bin:/usr/local/bin` },
      },
    );
  } finally {
    await rmdir(REFRESH_LOCK).catch(() => undefined);
  }
}

export async function fetchUsage(): Promise<Usage> {
  let saved = await readSavedUsage();
  const age = () => Date.now() - saved.fetchedAtMs;

  if (!saved.raw || age() >= FRESH_MS) {
    const claude = findClaude();
    if (!claude && !saved.raw) {
      throw new UsageError("not-installed", "Install Claude Code and sign in to see usage");
    }
    if (claude) {
      try {
        await refreshThroughClaudeCode(claude);
      } catch {
        // Fall through to whatever Claude Code has saved.
      }
      saved = await readSavedUsage();
    }
  }

  if (!saved.raw) {
    if (!saved.signedIn) throw new UsageError("not-signed-in", "Sign in to Claude Code (run `claude`) to see usage");
    throw new UsageError("unknown", "Claude Code hasn't fetched your usage yet. Try again shortly.");
  }
  return normalize(saved.raw, saved.plan, new Date(saved.fetchedAtMs).toISOString(), age() >= STALE_MS);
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
