import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type ProviderKey = "claude" | "codex" | "antigravity" | "kiro";

export const PROVIDER_FIELDS: readonly {
  key: ProviderKey;
  field: "claudeLimits" | "codexLimits" | "antigravityLimits" | "kiroLimits";
  label: string;
}[] = [
  { key: "claude", field: "claudeLimits", label: "Claude" },
  { key: "codex", field: "codexLimits", label: "Codex" },
  { key: "antigravity", field: "antigravityLimits", label: "Antigravity" },
  { key: "kiro", field: "kiroLimits", label: "Kiro" },
];

export const STALE_THRESHOLD_MS = 20 * 60 * 1000;

export const STALE_THRESHOLD_MS_BY_PROVIDER: Record<ProviderKey, number> = {
  claude: 20 * 60 * 1000,
  codex: 20 * 60 * 1000,
  antigravity: 60 * 60 * 1000,
  kiro: 120 * 60 * 1000,
};

export interface RawLimitWindow {
  state?: unknown;
  needsRefresh?: unknown;
  stale?: unknown;
  usedPercent?: unknown;
  lastUsedPercent?: unknown;
  observedAt?: unknown;
  resetsAt?: unknown;
  window?: unknown;
}

export interface ParsedLimit {
  provider: ProviderKey;
  providerLabel: string;
  window: string;
  usedPercent: number | null;
  remainingPercent: number | null;
  isStale: boolean;
  isResetPending: boolean;
  observedAt: Date | null;
  resetsAt: Date | null;
  staleText: string | null;
  resetText: string;
  detailText: string;
}

export type StatusKind = "ok" | "empty" | "missing" | "corrupt";

export interface LidnightStatusResult {
  kind: StatusKind;
  active: boolean;
  statusLine: string;
  version: string | null;
  limits: ParsedLimit[];
  errorMessage?: string;
}

export function defaultStatusPath(): string {
  return join(homedir(), ".lidnight", "status.json");
}

export function isLidnightInstalled(appPaths?: readonly string[]): boolean {
  const candidates = appPaths ?? ["/Applications/Lidnight.app", join(homedir(), "Applications", "Lidnight.app")];
  return candidates.some((p) => existsSync(p));
}

function parseIsoDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parsePercent(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, value));
}

export function formatDurationShort(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60_000));
  if (totalMinutes < 1) return "<1m";
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  return `${minutes}m`;
}

export function formatResetText(resetsAt: Date | null, isResetPending: boolean, now: Date): string {
  if (isResetPending) return "Reset (waiting for a new reading)";
  if (!resetsAt) return "Reset time unknown";
  const diff = resetsAt.getTime() - now.getTime();
  if (diff <= 0) return "Reset (waiting for a new reading)";
  return `Resets in ${formatDurationShort(diff)}`;
}

export function formatStaleText(isStale: boolean, observedAt: Date | null, now: Date): string | null {
  if (!isStale) return null;
  if (!observedAt) return "Stale · earlier reading";
  const ageMs = Math.max(0, now.getTime() - observedAt.getTime());
  return `Stale · ${formatDurationShort(ageMs)} ago`;
}

// Lidnight writes window names in the app's own language; Raycast shows English.
export function englishWindowName(name: string): string {
  return name
    .replace(/(\d+)\s*(?:시간|時間)/g, "$1-hour")
    .replace(/주간|週間/g, "Weekly")
    .replace(/월간|月間/g, "Monthly")
    .replace(/일간|日間/g, "Daily")
    .replace(/(\d+)\s*(?:분|分)/g, "$1-min")
    .replace(/월 한도|月の上限|月間上限/g, "Monthly")
    .replace(/사용 금액|利用金額|使用金額/g, "Spend")
    .replace(/크레딧|クレジット/g, "Credits");
}

function parseWindow(raw: unknown, provider: ProviderKey, providerLabel: string, now: Date): ParsedLimit | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as RawLimitWindow;

  const windowName =
    typeof obj.window === "string" && obj.window.trim().length > 0 ? englishWindowName(obj.window.trim()) : "Limit";

  const observedAt = parseIsoDate(obj.observedAt);
  const resetsAt = parseIsoDate(obj.resetsAt);
  const stateStr = typeof obj.state === "string" ? obj.state : "";

  const isResetPending = stateStr === "resetPending" || (resetsAt !== null && resetsAt.getTime() <= now.getTime());

  const freshUsed = parsePercent(obj.usedPercent);
  const lastUsed = parsePercent(obj.lastUsedPercent);
  const effectiveUsed = freshUsed ?? lastUsed;

  const staleThresholdMs = STALE_THRESHOLD_MS_BY_PROVIDER[provider];
  const observedTooOld = observedAt !== null && now.getTime() - observedAt.getTime() > staleThresholdMs;
  const exhaustedUntilReset =
    resetsAt !== null && resetsAt.getTime() > now.getTime() && effectiveUsed !== null && effectiveUsed >= 99.5;

  const isStale =
    !isResetPending &&
    !exhaustedUntilReset &&
    (obj.stale === true || stateStr === "stale" || (obj.needsRefresh === true && freshUsed === null) || observedTooOld);

  const remainingPercent =
    isResetPending || effectiveUsed === null ? null : Math.max(0, Math.min(100, Math.round(100 - effectiveUsed)));

  const staleText = formatStaleText(isStale, observedAt, now);
  const resetText = formatResetText(resetsAt, isResetPending, now);

  const parts: string[] = [];
  if (remainingPercent !== null) {
    parts.push(`${remainingPercent}% left`);
  }
  if (staleText) {
    parts.push(staleText);
  }
  parts.push(resetText);

  return {
    provider,
    providerLabel,
    window: windowName,
    usedPercent: isResetPending || effectiveUsed === null ? null : Math.round(effectiveUsed),
    remainingPercent,
    isStale,
    isResetPending,
    observedAt,
    resetsAt,
    staleText,
    resetText,
    detailText: parts.join(" · "),
  };
}

export function parseStatusJson(rawText: string, now: Date = new Date()): LidnightStatusResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return {
      kind: "corrupt",
      active: false,
      statusLine: "",
      version: null,
      limits: [],
      errorMessage: err instanceof Error ? err.message : "Invalid JSON in status.json",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      kind: "corrupt",
      active: false,
      statusLine: "",
      version: null,
      limits: [],
      errorMessage: "status.json root must be a JSON object",
    };
  }

  const root = parsed as Record<string, unknown>;
  const limits: ParsedLimit[] = [];

  for (const { key, field, label } of PROVIDER_FIELDS) {
    const arr = root[field];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      const limit = parseWindow(item, key, label, now);
      if (limit) limits.push(limit);
    }
  }

  return {
    kind: limits.length > 0 ? "ok" : "empty",
    active: root.active === true,
    statusLine: typeof root.status === "string" ? root.status : "",
    version: typeof root.version === "string" ? root.version : null,
    limits,
  };
}

export function readLidnightStatus(options?: { statusPath?: string; now?: Date }): LidnightStatusResult {
  const filePath = options?.statusPath ?? defaultStatusPath();
  const now = options?.now ?? new Date();
  if (!existsSync(filePath)) {
    return {
      kind: "missing",
      active: false,
      statusLine: "",
      version: null,
      limits: [],
    };
  }
  try {
    const raw = readFileSync(filePath, "utf8");
    return parseStatusJson(raw, now);
  } catch (err) {
    return {
      kind: "corrupt",
      active: false,
      statusLine: "",
      version: null,
      limits: [],
      errorMessage: err instanceof Error ? err.message : "Unable to read status.json",
    };
  }
}

export function lowestRemainingLimit(limits: readonly ParsedLimit[]): ParsedLimit | null {
  const withRemaining = limits.filter((l) => l.remainingPercent !== null);
  if (withRemaining.length === 0) return null;
  const fresh = withRemaining.filter((l) => !l.isStale);
  const pool = fresh.length > 0 ? fresh : withRemaining;
  return pool.reduce((lowest, cur) =>
    (cur.remainingPercent ?? 101) < (lowest.remainingPercent ?? 101) ? cur : lowest,
  );
}

export function formatMenuBarTitle(result: LidnightStatusResult): string {
  if (result.kind !== "ok") return "Lidnight";
  const lowest = lowestRemainingLimit(result.limits);
  if (!lowest || lowest.remainingPercent === null) return "Lidnight";
  const suffix = lowest.isStale ? " (stale)" : "";
  return `${lowest.providerLabel} ${lowest.remainingPercent}%${suffix}`;
}
