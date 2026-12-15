import { Cache, Color, Icon, Image } from "@raycast/api";
import {
  allServers,
  errorMessage,
  fetchServerUsageSnapshot,
  ServerProviderResetCredits,
  ServerProviderUsageLimits,
  ServerProviderUsageWindow,
  ServerUsageSnapshot,
  UsageLimitSourceAccount,
} from "./t3";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const STALE_AFTER_MS = 20 * MINUTE_MS;
const SHARED_CACHE_TTL_MS = 25_000;
const SHARED_CACHE_KEY = "t3-usage-limits-snapshot-v1";

const snapshotCache = new Cache();

const DRIVER_LABELS: Record<string, string> = {
  claudeAgent: "Claude",
  claude: "Claude",
  codex: "Codex",
  cursor: "Cursor",
  antigravity: "Antigravity",
  grok: "Grok",
  opencode: "OpenCode",
  pi: "Pi",
  muse: "Muse",
};

const WINDOW_KIND_ORDER: Record<ServerProviderUsageWindow["kind"], number> = {
  session: 0,
  weekly: 1,
  monthly: 2,
  other: 3,
};

const CURSOR_WINDOWS = [
  { id: "totalPercentUsed", label: "Overall" },
  { id: "autoPercentUsed", label: "Cursor Models" },
  { id: "apiPercentUsed", label: "Other Models" },
] as const;

export type LimitPace = "ahead" | "on" | "under";

export type LimitWindowItem = {
  id: string;
  providerKey: string;
  providerName: string;
  shortProviderName: string;
  driver: string;
  plan?: string;
  email?: string;
  accountLabel?: string;
  environmentLabel?: string;
  windowId: string;
  kind: ServerProviderUsageWindow["kind"];
  label: string;
  shortWindowLabel: string;
  ultraShortTitle: string;
  usedPercent: number;
  remainingPercent: number;
  resetsAt?: string;
  windowDurationMins?: number;
  pace: LimitPace | null;
  checkedAt: string;
  resetCredits?: ServerProviderResetCredits;
  externalUsage?: { label: string; url: string };
};

export type LimitProviderGroup = {
  key: string;
  name: string;
  shortName: string;
  driver: string;
  plan?: string;
  email?: string;
  accountLabel?: string;
  sourceLabel?: string;
  environmentLabel?: string;
  checkedAt: string;
  windows: LimitWindowItem[];
  resetCredits?: ServerProviderResetCredits;
  externalUsage?: { label: string; url: string };
  notice?: string;
};

export type UsageLimitsSnapshot = {
  groups: LimitProviderGroup[];
  windows: LimitWindowItem[];
  fetchedAt: number;
  serverCount: number;
  warnings: string[];
};

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}

export function remainingPercentOf(usedPercent: number): number {
  return Math.round(100 - clampPercent(usedPercent));
}

export function usedPercentOf(usedPercent: number): number {
  return Math.round(clampPercent(usedPercent));
}

export function limitColor(usedPercent: number): Color {
  const used = clampPercent(usedPercent);
  if (used >= 90) {
    return Color.Red;
  }
  if (used >= 70) {
    return Color.Yellow;
  }
  return Color.Green;
}

/** Native Raycast progress ring icon that adapts cleanly across light/dark widget renders. */
export function progressIconFor(
  fraction: number,
  tintColor: Color,
): Image.ImageLike {
  const clamped = Math.max(0, Math.min(1, fraction));
  let source = Icon.CircleProgress;
  if (clamped >= 0.875) {
    source = Icon.CircleProgress100;
  } else if (clamped >= 0.625) {
    source = Icon.CircleProgress75;
  } else if (clamped >= 0.375) {
    source = Icon.CircleProgress50;
  } else if (clamped >= 0.125) {
    source = Icon.CircleProgress25;
  }
  return { source, tintColor };
}

export function formatResetsIn(
  resetsAt: string | undefined,
  now = Date.now(),
): string | null {
  if (!resetsAt) {
    return null;
  }
  const at = Date.parse(resetsAt);
  if (!Number.isFinite(at)) {
    return null;
  }
  const diff = at - now;
  if (diff < -MINUTE_MS) {
    return "reset passed";
  }
  if (diff <= MINUTE_MS) {
    return "resets now";
  }
  const days = Math.floor(diff / DAY_MS);
  const hours = Math.floor((diff % DAY_MS) / HOUR_MS);
  const minutes = Math.floor((diff % HOUR_MS) / MINUTE_MS);
  if (days > 0) {
    return hours > 0 ? `in ${days}d ${hours}h` : `in ${days}d`;
  }
  if (hours > 0) {
    return minutes > 0 ? `in ${hours}h ${minutes}m` : `in ${hours}h`;
  }
  return `in ${Math.max(1, minutes)}m`;
}

export function formatCheckedAgo(
  checkedAt: string | number,
  now = Date.now(),
): string {
  const ts = typeof checkedAt === "number" ? checkedAt : Date.parse(checkedAt);
  if (!Number.isFinite(ts)) {
    return "recently";
  }
  const diff = Math.max(0, now - ts);
  if (diff < MINUTE_MS) {
    return "just now";
  }
  const mins = Math.floor(diff / MINUTE_MS);
  if (mins < 60) {
    return `${mins}m ago`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  return `${Math.floor(hours / 24)}d ago`;
}

export function isReadingStale(
  checkedAt: string | undefined,
  now = Date.now(),
): boolean {
  if (!checkedAt) {
    return false;
  }
  const ts = Date.parse(checkedAt);
  return Number.isFinite(ts) && now - ts > STALE_AFTER_MS;
}

function defaultWindowDurationMins(
  window: Pick<ServerProviderUsageWindow, "kind" | "windowDurationMins">,
): number | null {
  if (window.windowDurationMins && window.windowDurationMins > 0) {
    return window.windowDurationMins;
  }
  if (window.kind === "session") {
    return 5 * 60;
  }
  if (window.kind === "weekly") {
    return 7 * 24 * 60;
  }
  return null;
}

export function computePace(
  window: Pick<
    ServerProviderUsageWindow,
    "kind" | "usedPercent" | "resetsAt" | "windowDurationMins"
  >,
  now = Date.now(),
): LimitPace | null {
  const durationMins = defaultWindowDurationMins(window);
  if (!durationMins || !window.resetsAt) {
    return null;
  }
  const resetAt = Date.parse(window.resetsAt);
  if (!Number.isFinite(resetAt) || resetAt <= now) {
    return null;
  }
  const durationMs = durationMins * MINUTE_MS;
  const elapsedShare = 1 - (resetAt - now) / durationMs;
  if (elapsedShare <= 0.02 || elapsedShare >= 1) {
    return null;
  }
  const expectedUsed = elapsedShare * 100;
  const delta = clampPercent(window.usedPercent) - expectedUsed;
  if (delta >= 10) {
    return "ahead";
  }
  if (delta <= -10) {
    return "under";
  }
  return "on";
}

function driverDisplayName(driver: string, displayName?: string): string {
  const trimmed = displayName?.trim();
  if (trimmed) {
    return trimmed;
  }
  return DRIVER_LABELS[driver] ?? driver;
}

function antigravityGroup(
  window: Pick<ServerProviderUsageWindow, "id" | "label">,
) {
  const sep = window.label.indexOf(" · ");
  const labelGroup =
    sep > 0 ? window.label.slice(0, sep).trim().toLowerCase() : null;
  const idPrefix = window.id.match(/^(.+)-[^-]+$/)?.[1]?.toLowerCase() ?? null;
  const key =
    (labelGroup !== "antigravity" ? labelGroup : null) ??
    idPrefix ??
    window.id.toLowerCase();
  if (
    idPrefix === "gemini" ||
    idPrefix?.startsWith("gemini-") ||
    labelGroup?.startsWith("gemini")
  ) {
    return { rank: 0, key };
  }
  if (
    idPrefix === "3p" ||
    idPrefix?.startsWith("3p-") ||
    labelGroup?.includes("claude") ||
    labelGroup?.includes("gpt")
  ) {
    return { rank: 1, key };
  }
  return { rank: 2, key };
}

function compareWindows(
  driver: string,
  left: ServerProviderUsageWindow,
  right: ServerProviderUsageWindow,
): number {
  if (driver === "antigravity") {
    const lg = antigravityGroup(left);
    const rg = antigravityGroup(right);
    return (
      lg.rank - rg.rank ||
      lg.key.localeCompare(rg.key) ||
      WINDOW_KIND_ORDER[left.kind] - WINDOW_KIND_ORDER[right.kind] ||
      left.id.localeCompare(right.id)
    );
  }
  if (driver === "cursor") {
    const lr = CURSOR_WINDOWS.findIndex((w) => w.id === left.id);
    const rr = CURSOR_WINDOWS.findIndex((w) => w.id === right.id);
    return (
      (lr < 0 ? CURSOR_WINDOWS.length : lr) -
      (rr < 0 ? CURSOR_WINDOWS.length : rr)
    );
  }
  return WINDOW_KIND_ORDER[left.kind] - WINDOW_KIND_ORDER[right.kind];
}

type NormalizedWindow = ServerProviderUsageWindow & { suppressed?: boolean };

function normalizeProviderWindows(
  driver: string,
  limits: ServerProviderUsageLimits,
  now: number,
): NormalizedWindow[] {
  let windows: NormalizedWindow[] = limits.windows.filter((w) =>
    Number.isFinite(w.usedPercent),
  );

  // Cursor reports Overall alongside Cursor Models / Other Models; match T3 Code by hiding
  // the redundant Overall row when both sub-buckets exist or when it duplicates Auto.
  if (driver === "cursor") {
    const auto = windows.find((w) => w.id === "autoPercentUsed");
    const api = windows.find((w) => w.id === "apiPercentUsed");
    const total = windows.find((w) => w.id === "totalPercentUsed");
    const duplicateTotal =
      windows.length === 2 &&
      Boolean(total && auto) &&
      total?.usedPercent === auto?.usedPercent &&
      total?.resetsAt === auto?.resetsAt;
    if ((auto && api) || duplicateTotal) {
      windows = windows.filter((w) => w.id !== "totalPercentUsed");
    }
    windows = windows.map((w) => {
      const known = CURSOR_WINDOWS.find((entry) => entry.id === w.id);
      return known ? { ...w, label: known.label } : w;
    });
  }

  // If Claude or Codex weekly quota is currently exhausted (and its reset has not passed),
  // the session bucket is effectively blocked too.
  const cutoff = Math.max(now, Date.parse(limits.checkedAt) || 0);
  const spentWeekly = windows.find((w) => {
    if (w.usedPercent < 100) {
      return false;
    }
    const isWeekly =
      driver === "claudeAgent" || driver === "claude"
        ? w.id === "seven_day"
        : driver === "codex" && w.kind === "weekly";
    if (!isWeekly) {
      return false;
    }
    const resetAt = w.resetsAt ? Date.parse(w.resetsAt) : NaN;
    return !Number.isFinite(resetAt) || resetAt > cutoff;
  });

  if (spentWeekly) {
    const weeklyReset = spentWeekly.resetsAt
      ? Date.parse(spentWeekly.resetsAt)
      : NaN;
    windows = windows.map((w) => {
      if (w.kind !== "session") {
        return w;
      }
      const sessionReset = w.resetsAt ? Date.parse(w.resetsAt) : NaN;
      let effectiveReset = spentWeekly.resetsAt;
      if (
        Number.isFinite(weeklyReset) &&
        Number.isFinite(sessionReset) &&
        sessionReset > weeklyReset &&
        w.usedPercent >= 100
      ) {
        effectiveReset = w.resetsAt;
      }
      return {
        ...w,
        usedPercent: 100,
        resetsAt: effectiveReset,
        windowDurationMins: undefined,
        suppressed: true,
      };
    });
  }

  return windows.sort((a, b) => compareWindows(driver, a, b));
}

function shortProviderLabel(name: string, driver: string): string {
  const lower = name.toLowerCase();
  if (lower.startsWith("grok build")) {
    return "Grok";
  }
  if (driver === "antigravity" && lower === "antigravity") {
    return "Antigravity";
  }
  return name.split(/\s+/)[0] ?? name;
}

function shortWindowLabelOf(
  label: string,
  kind: ServerProviderUsageWindow["kind"],
): string {
  if (/^cursor models$/i.test(label)) {
    return "Cursor";
  }
  if (/^other models$/i.test(label)) {
    return "Other";
  }
  if (/^overall$/i.test(label)) {
    return "All";
  }
  if (/^weekly$/i.test(label)) {
    return "7d";
  }
  if (/^(5-hour|session)$/i.test(label)) {
    return "5h";
  }
  if (/^monthly$/i.test(label)) {
    return "30d";
  }
  const cleaned = label
    .replace(/\bGemini Models\b/i, "Gemini")
    .replace(/\bClaude and GPT models\b/i, "Claude/GPT")
    .replace(/\bCursor Models\b/i, "Cursor")
    .replace(/\bOther Models\b/i, "Other")
    .replace(/\b5-hour\b/i, "5h")
    .replace(/\bWeekly · /i, "")
    .replace(/\bWeekly\b/i, "7d")
    .replace(/\s*·\s*/g, " ")
    .trim();
  if (cleaned) {
    return cleaned;
  }
  return kind === "session" ? "5h" : kind === "weekly" ? "7d" : label;
}

function buildUltraShortTitle(
  shortProvider: string,
  shortWindow: string,
  disambiguator?: string,
): string {
  if (/^(gemini|claude\/gpt)\b/i.test(shortWindow)) {
    return disambiguator ? `${shortWindow} (${disambiguator})` : shortWindow;
  }
  if (shortWindow.toLowerCase().startsWith(shortProvider.toLowerCase())) {
    return shortWindow;
  }
  return `${shortProvider} ${shortWindow}`;
}

function accountIdentity(
  driver: string,
  email: string | undefined,
  workspaceId: string | undefined,
  limits: ServerProviderUsageLimits,
): string | null {
  const normEmail = email?.trim().toLowerCase();
  const base = normEmail
    ? `${driver}:${normEmail}`
    : limits.credentialFingerprint
      ? `${driver}:cred:${limits.credentialFingerprint}`
      : null;
  if (!base) {
    return null;
  }
  return workspaceId ? `${base}:${workspaceId}` : base;
}

function limitsNotice(limits: ServerProviderUsageLimits): string | null {
  if (limits.needsUsageAccess) {
    return "Usage access not granted in T3 Code";
  }
  if (limits.zeroSpendCap) {
    return "$0 monthly spend cap";
  }
  if (limits.unavailable) {
    return (
      limits.unavailable.message ??
      (limits.unavailable.reason === "unsupported"
        ? "Limits unsupported by provider"
        : "Failed to probe usage limits")
    );
  }
  const validWindows = limits.windows.filter((w) =>
    Number.isFinite(w.usedPercent),
  );
  if (validWindows.length === 0) {
    return limits.externalUsage
      ? `Check limits on ${limits.externalUsage.label}`
      : "No usage windows reported";
  }
  return null;
}

type RawAccount = {
  dedupeKey: string;
  name: string;
  driver: string;
  plan?: string;
  email?: string;
  accountLabel?: string;
  sourceLabel?: string;
  fromSource?: boolean;
  environmentLabel?: string;
  limits: ServerProviderUsageLimits;
};

function mergeAccount(
  map: Map<string, RawAccount>,
  candidate: RawAccount,
): void {
  const existing = map.get(candidate.dedupeKey);
  if (!existing) {
    map.set(candidate.dedupeKey, candidate);
    return;
  }
  const existingUsable = limitsNotice(existing.limits) === null;
  const candidateUsable = limitsNotice(candidate.limits) === null;
  const existingTs = Date.parse(existing.limits.checkedAt) || 0;
  const candidateTs = Date.parse(candidate.limits.checkedAt) || 0;
  if (
    (candidateUsable && !existingUsable) ||
    (candidateUsable === existingUsable && candidateTs > existingTs)
  ) {
    map.set(candidate.dedupeKey, {
      ...candidate,
      name: candidate.name || existing.name,
      plan: candidate.plan ?? existing.plan,
      email: candidate.email ?? existing.email,
      accountLabel: candidate.accountLabel ?? existing.accountLabel,
      sourceLabel: candidate.sourceLabel ?? existing.sourceLabel,
    });
  }
}

function collectRawAccounts(snapshots: ServerUsageSnapshot[]): RawAccount[] {
  const map = new Map<string, RawAccount>();
  const multiServer = snapshots.length > 1;

  for (const snapshot of snapshots) {
    const envLabel = multiServer ? snapshot.environmentLabel : undefined;

    for (const provider of snapshot.providers) {
      if (
        !provider.enabled ||
        !provider.installed ||
        provider.availability === "unavailable" ||
        !provider.usageLimits
      ) {
        continue;
      }
      const identity = accountIdentity(
        provider.driver,
        provider.auth.email,
        provider.auth.workspaceId,
        provider.usageLimits,
      );
      const fallbackKey = `${snapshot.environmentId}:${provider.instanceId}`;
      mergeAccount(map, {
        dedupeKey: identity ?? fallbackKey,
        name: driverDisplayName(provider.driver, provider.displayName),
        driver: provider.driver,
        plan: provider.auth.label,
        email: provider.auth.email,
        environmentLabel: envLabel,
        limits: provider.usageLimits,
      });
    }

    for (const source of snapshot.usageLimitSources) {
      for (const account of source.accounts as UsageLimitSourceAccount[]) {
        const identity = accountIdentity(
          account.driver,
          account.email,
          account.workspaceId,
          account.usageLimits,
        );
        const fallbackKey = `${snapshot.environmentId}:${source.id}:${account.id}`;
        const fileLabel = account.id.replace(/\.json$/i, "");
        mergeAccount(map, {
          dedupeKey: identity ?? fallbackKey,
          name: driverDisplayName(account.driver),
          driver: account.driver,
          plan: account.plan,
          email: account.email,
          accountLabel: account.email ? undefined : fileLabel,
          sourceLabel: source.label,
          fromSource: true,
          environmentLabel: envLabel,
          limits: account.usageLimits,
        });
      }

      if (source.kind === "http" && source.quotaAccounts?.length) {
        for (const quota of source.quotaAccounts) {
          const key = `${snapshot.environmentId}:${source.id}:http:${quota.id}`;
          mergeAccount(map, {
            dedupeKey: key,
            name: quota.label || source.label,
            driver: "http",
            sourceLabel: source.label,
            fromSource: true,
            environmentLabel: envLabel,
            limits: {
              checkedAt: source.checkedAt,
              windows: quota.windows,
            },
          });
        }
      }

      // Surface CLI Proxy / HTTP source errors when the hub returned no accounts.
      if (
        source.error &&
        source.accounts.length === 0 &&
        !(source.quotaAccounts && source.quotaAccounts.length > 0)
      ) {
        const key = `${snapshot.environmentId}:source-error:${source.id}`;
        mergeAccount(map, {
          dedupeKey: key,
          name: source.label,
          driver: source.kind,
          sourceLabel: source.kind === "cliproxy" ? "CLI Proxy" : "HTTP Quota",
          fromSource: true,
          environmentLabel: envLabel,
          limits: {
            checkedAt: source.checkedAt,
            windows: [],
            unavailable: {
              reason: "probeFailed",
              message: source.error,
            },
          },
        });
      }
    }
  }

  return [...map.values()];
}

function accountTag(account: RawAccount, index: number): string {
  if (account.email) {
    const local = account.email.split("@")[0]?.trim();
    if (local) {
      return local.slice(0, 12);
    }
  }
  if (account.accountLabel) {
    return account.accountLabel.slice(0, 12);
  }
  return `#${index + 1}`;
}

export function buildUsageLimitsSnapshot(
  snapshots: ServerUsageSnapshot[],
  warnings: string[] = [],
  now = Date.now(),
): UsageLimitsSnapshot {
  const accounts = collectRawAccounts(snapshots);

  // Track drivers that have live windows from a CLI Proxy / HTTP source so redundant
  // native "unsupported" placeholders (like proxy-backed Claude or ChatGPT-link Codex)
  // do not clutter the view, while still keeping actionable notices (needsUsageAccess / probeFailed).
  const sourceDriversWithWindows = new Set<string>();
  const liveCountByDriver = new Map<string, number>();
  for (const account of accounts) {
    if (limitsNotice(account.limits) === null) {
      liveCountByDriver.set(
        account.driver,
        (liveCountByDriver.get(account.driver) ?? 0) + 1,
      );
      if (account.fromSource) {
        sourceDriversWithWindows.add(account.driver);
      }
    }
  }

  const seenDriverIndex = new Map<string, number>();
  const groups: LimitProviderGroup[] = [];
  const allWindows: LimitWindowItem[] = [];

  for (const account of accounts) {
    const notice = limitsNotice(account.limits);
    const ordered = notice
      ? []
      : normalizeProviderWindows(account.driver, account.limits, now);

    // Skip unsupported native entries (including external-only stubs when a hub supplies
    // live windows for the same driver), but preserve needsUsageAccess and probeFailed notices.
    if (windowCountIsEmpty(ordered)) {
      const isUnsupported =
        account.limits.unavailable?.reason === "unsupported";
      if (
        isUnsupported &&
        (!account.limits.externalUsage ||
          sourceDriversWithWindows.has(account.driver))
      ) {
        continue;
      }
    }

    const driverCount = liveCountByDriver.get(account.driver) ?? 0;
    const isLiveDuplicate = ordered.length > 0 && driverCount > 1;
    const dupIndex = seenDriverIndex.get(account.driver) ?? 0;
    if (ordered.length > 0) {
      seenDriverIndex.set(account.driver, dupIndex + 1);
    }

    const disambiguator = isLiveDuplicate
      ? accountTag(account, dupIndex)
      : undefined;
    const displayName = disambiguator
      ? `${account.name} (${disambiguator})`
      : account.name;
    const baseShort = shortProviderLabel(account.name, account.driver);
    const shortProvider = disambiguator
      ? `${baseShort} ${disambiguator}`
      : baseShort;

    const windowItems: LimitWindowItem[] = ordered.map((win) => {
      const used = usedPercentOf(win.usedPercent);
      const remaining = remainingPercentOf(win.usedPercent);
      const shortWindow = shortWindowLabelOf(win.label, win.kind);
      return {
        id: `${account.dedupeKey}:${win.id}`,
        providerKey: account.dedupeKey,
        providerName: displayName,
        shortProviderName: shortProvider,
        driver: account.driver,
        plan: account.plan,
        email: account.email,
        accountLabel: account.accountLabel,
        environmentLabel: account.environmentLabel,
        windowId: win.id,
        kind: win.kind,
        label: win.label,
        shortWindowLabel: shortWindow,
        ultraShortTitle: buildUltraShortTitle(
          shortProvider,
          shortWindow,
          disambiguator,
        ),
        usedPercent: used,
        remainingPercent: remaining,
        resetsAt: win.resetsAt,
        windowDurationMins: win.windowDurationMins,
        pace: win.suppressed ? null : computePace(win, now),
        checkedAt: account.limits.checkedAt,
        resetCredits: account.limits.resetCredits,
        externalUsage: account.limits.externalUsage,
      };
    });

    groups.push({
      key: account.dedupeKey,
      name: displayName,
      shortName: shortProvider,
      driver: account.driver,
      plan: account.plan,
      email: account.email,
      accountLabel: account.accountLabel,
      sourceLabel: account.sourceLabel,
      environmentLabel: account.environmentLabel,
      checkedAt: account.limits.checkedAt,
      windows: windowItems,
      resetCredits: account.limits.resetCredits,
      externalUsage: account.limits.externalUsage,
      notice: notice ?? undefined,
    });
    allWindows.push(...windowItems);
  }

  return {
    groups,
    windows: allWindows,
    fetchedAt: now,
    serverCount: snapshots.length,
    warnings,
  };
}

function windowCountIsEmpty(windows: NormalizedWindow[]): boolean {
  return windows.length === 0;
}

function readSharedCache(): UsageLimitsSnapshot | null {
  try {
    const raw = snapshotCache.get(SHARED_CACHE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as UsageLimitsSnapshot;
    if (
      typeof parsed?.fetchedAt === "number" &&
      Date.now() - parsed.fetchedAt < SHARED_CACHE_TTL_MS
    ) {
      return parsed;
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

export async function loadAllUsageLimits(
  options: {
    refresh?: boolean;
    fresh?: boolean;
    budgetMs?: number;
    bypassCache?: boolean;
  } = {},
): Promise<UsageLimitsSnapshot> {
  if (!options.fresh && !options.bypassCache) {
    const cached = readSharedCache();
    if (cached) {
      return cached;
    }
  }

  const servers = await allServers();
  const budgetMs = options.budgetMs ?? 12_000;
  const results = await Promise.allSettled(
    servers.map((server) =>
      fetchServerUsageSnapshot(server, {
        refresh: options.refresh,
        fresh: options.fresh,
        budgetMs,
      }),
    ),
  );
  const fulfilled: ServerUsageSnapshot[] = [];
  const warnings: string[] = [];
  let firstError: unknown;

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      fulfilled.push(result.value);
    } else {
      firstError ??= result.reason;
      warnings.push(`${servers[index].origin}: ${errorMessage(result.reason)}`);
    }
  });

  if (fulfilled.length === 0) {
    throw firstError instanceof Error
      ? firstError
      : new Error(errorMessage(firstError));
  }

  const snapshot = buildUsageLimitsSnapshot(fulfilled, warnings);
  try {
    snapshotCache.set(SHARED_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // cache writes are best-effort
  }
  return snapshot;
}

export function filterAndSortWindows(
  windows: LimitWindowItem[],
  options: {
    providerFilter?: string;
    sortOrder?: "provider" | "lowest-remaining";
  } = {},
): LimitWindowItem[] {
  const tokens = (options.providerFilter ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  let filtered =
    tokens.length === 0
      ? windows
      : windows.filter((item) => {
          const haystack =
            `${item.providerName} ${item.driver} ${item.label}`.toLowerCase();
          return tokens.some((token) => haystack.includes(token));
        });

  if (options.sortOrder === "lowest-remaining") {
    filtered = [...filtered].sort(
      (a, b) => a.remainingPercent - b.remainingPercent,
    );
  }

  return filtered;
}

/** Picks the tightest (lowest remaining / highest used) window for a provider group. */
export function tightestWindowOf(
  group: LimitProviderGroup,
): LimitWindowItem | undefined {
  if (group.windows.length === 0) {
    return undefined;
  }
  return [...group.windows].sort(
    (a, b) => a.remainingPercent - b.remainingPercent,
  )[0];
}

/** Filters provider groups with active windows and sorts them cleanly. */
export function filterAndSortGroups(
  groups: LimitProviderGroup[],
  options: {
    providerFilter?: string;
    sortOrder?: "provider" | "lowest-remaining";
  } = {},
): LimitProviderGroup[] {
  const tokens = (options.providerFilter ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  let filtered = groups.filter((group) => group.windows.length > 0);
  if (tokens.length > 0) {
    filtered = filtered.filter((group) => {
      const haystack =
        `${group.name} ${group.shortName} ${group.driver} ${group.windows.map((w) => w.label).join(" ")}`.toLowerCase();
      return tokens.some((token) => haystack.includes(token));
    });
  }

  if (options.sortOrder === "lowest-remaining") {
    filtered = [...filtered].sort((a, b) => {
      const aMin = tightestWindowOf(a)?.remainingPercent ?? 100;
      const bMin = tightestWindowOf(b)?.remainingPercent ?? 100;
      return aMin - bMin;
    });
  }

  return filtered;
}

/** Compact multi-bucket percentage strip for one provider row, e.g. "28% · 0%" or "97% · 92% · 100%". */
export function providerPercentStrip(
  group: LimitProviderGroup,
  showRemaining: boolean,
  maxBuckets = 3,
): string {
  const values = group.windows
    .slice(0, maxBuckets)
    .map((win) => `${showRemaining ? win.remainingPercent : win.usedPercent}%`);
  return values.join(" · ");
}

/** Detailed multi-bucket summary with short labels, e.g. "7d 28% · Fable 0%". */
export function providerBucketSummary(
  group: LimitProviderGroup,
  showRemaining: boolean,
  maxBuckets = 4,
): string {
  return group.windows
    .slice(0, maxBuckets)
    .map(
      (win) =>
        `${win.shortWindowLabel} ${showRemaining ? win.remainingPercent : win.usedPercent}%`,
    )
    .join(" · ");
}

/** Short reset badge without leading "in ", e.g. "4d 9h", "now", or "stale". */
export function formatShortReset(
  resetsAt: string | undefined,
  now = Date.now(),
): string | null {
  const full = formatResetsIn(resetsAt, now);
  if (!full) {
    return null;
  }
  if (full === "resets now") {
    return "now";
  }
  if (full === "reset passed") {
    return "stale";
  }
  return full.replace(/^in\s+/, "");
}

export type CompactRowBucket = {
  id: string;
  label: string;
  usedPercent: number;
  remainingPercent: number;
  resetsAt?: string;
  window: LimitWindowItem;
};

export type CompactRowGroup = {
  key: string;
  title: string;
  checkedAt: string;
  tightest: LimitWindowItem;
  buckets: CompactRowBucket[];
  sourceGroup: LimitProviderGroup;
};

function bucketBadgeLabel(
  win: LimitWindowItem,
  strippedPrefix?: boolean,
): string {
  if (strippedPrefix) {
    if (win.kind === "session") {
      return "5h";
    }
    if (win.kind === "weekly") {
      return "7d";
    }
    if (win.kind === "monthly") {
      return "30d";
    }
  }
  if (/^cursor$/i.test(win.shortWindowLabel)) {
    return "Cur";
  }
  return win.shortWindowLabel;
}

/** Splits provider groups into compact 1-row summaries where each bucket keeps its own
 * short label and status color (e.g. `Claude | 7d 27%  Fable 0%  4d 8h`). Multi-family
 * Antigravity accounts split into `Gemini` (`5h`, `7d`) and `AG Cl/GPT` (`5h`, `7d`) so
 * every row stays readable with at most 2-3 labeled buckets. */
export function buildCompactRowGroups(
  groups: LimitProviderGroup[],
  options: {
    providerFilter?: string;
    sortOrder?: "provider" | "lowest-remaining";
  } = {},
): CompactRowGroup[] {
  const filteredGroups = filterAndSortGroups(groups, {
    providerFilter: options.providerFilter,
    sortOrder: "provider",
  });

  const rows: CompactRowGroup[] = [];

  for (const group of filteredGroups) {
    if (group.driver === "antigravity" && group.windows.length > 2) {
      const gemini = group.windows.filter((w) =>
        /^gemini\b/i.test(w.shortWindowLabel),
      );
      const thirdParty = group.windows.filter(
        (w) => !/^gemini\b/i.test(w.shortWindowLabel),
      );
      if (gemini.length > 0 && thirdParty.length > 0) {
        const geminiTightest = [...gemini].sort(
          (a, b) => a.remainingPercent - b.remainingPercent,
        )[0];
        const tpTightest = [...thirdParty].sort(
          (a, b) => a.remainingPercent - b.remainingPercent,
        )[0];
        const suffix =
          group.name !== "Antigravity"
            ? group.name.replace(/^Antigravity\s*/i, "").trim()
            : "";
        rows.push({
          key: `${group.key}:gemini`,
          title: suffix
            ? `Antigravity · Gemini ${suffix}`
            : "Antigravity · Gemini",
          checkedAt: group.checkedAt,
          tightest: geminiTightest,
          buckets: gemini.map((w) => ({
            id: w.id,
            label: bucketBadgeLabel(w, true),
            usedPercent: w.usedPercent,
            remainingPercent: w.remainingPercent,
            resetsAt: w.resetsAt,
            window: w,
          })),
          sourceGroup: group,
        });
        rows.push({
          key: `${group.key}:3p`,
          title: suffix
            ? `Antigravity · Claude/GPT ${suffix}`
            : "Antigravity · Claude/GPT",
          checkedAt: group.checkedAt,
          tightest: tpTightest,
          buckets: thirdParty.map((w) => ({
            id: w.id,
            label: bucketBadgeLabel(w, true),
            usedPercent: w.usedPercent,
            remainingPercent: w.remainingPercent,
            resetsAt: w.resetsAt,
            window: w,
          })),
          sourceGroup: group,
        });
        continue;
      }
    }

    const tightest = tightestWindowOf(group);
    if (!tightest) {
      continue;
    }
    rows.push({
      key: group.key,
      title: group.shortName,
      checkedAt: group.checkedAt,
      tightest,
      buckets: group.windows.map((w) => ({
        id: w.id,
        label: bucketBadgeLabel(w),
        usedPercent: w.usedPercent,
        remainingPercent: w.remainingPercent,
        resetsAt: w.resetsAt,
        window: w,
      })),
      sourceGroup: group,
    });
  }

  if (options.sortOrder === "lowest-remaining") {
    rows.sort(
      (a, b) => a.tightest.remainingPercent - b.tightest.remainingPercent,
    );
  }

  return rows;
}
