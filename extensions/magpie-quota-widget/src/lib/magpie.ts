import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  type ActiveAccount,
  type Provider,
  type Quota,
  type Quotas,
  type QuotaWindow,
  activeAccount,
  pickQuotaRecord,
  readingTime,
  timestamp,
} from "./accounts";

export const MAGPIE_CONFIG_DIR = path.join(os.homedir(), ".config", "magpie");
export const MAGPIE_CACHE_DIR = path.join(os.homedir(), ".cache", "magpie");

const PROVIDERS_STATE_PATH = path.join(
  MAGPIE_CACHE_DIR,
  "providers-state.json",
);
const PROVIDERS_CONFIG_PATH = path.join(MAGPIE_CONFIG_DIR, "providers.json");
const QUOTAS_PATH = path.join(MAGPIE_CONFIG_DIR, "quotas.json");
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
const FALLBACK_CACHE_TTL_MS = STALE_AFTER_MS;

export type QuotaDisplayMode = "remaining" | "used";

interface Reading {
  kind: "percentage" | "balance" | "unknown";
  fraction?: number;
  remainingFraction?: number;
  isZeroBalance?: boolean;
  value: string;
  readAt?: number;
  expired?: boolean;
  manual?: boolean;
}

export interface ProviderQuotaItem extends Reading {
  id: string;
  name: string;
  iconKey?: string;
  isStale: boolean;
  tooltip: string;
}

export interface MagpieSnapshot {
  items: ProviderQuotaItem[];
  hasConfigDir: boolean;
  error?: string;
  needsRetry?: boolean;
}

class FileProblem extends Error {}

/** Missing files can be normal on older installations. Other failures cannot. */
function readJsonFile<T>(filePath: string): T | undefined {
  let raw: string;
  try {
    raw = fs.readFileSync(filePath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
    throw new FileProblem(`Cannot read ${path.basename(filePath)}`);
  }
  try {
    const value = JSON.parse(raw);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value;
    }
  } catch {
    // JSON errors may contain a fragment of the user's configuration.
  }
  throw new FileProblem(`Invalid ${path.basename(filePath)}`);
}

function readProviders(): Provider[] | undefined {
  const state = readJsonFile<{ providers?: { providers?: Provider[] } }>(
    PROVIDERS_STATE_PATH,
  );
  if (state) {
    const providers = state.providers?.providers;
    if (!Array.isArray(providers)) {
      throw new FileProblem("Invalid providers-state.json");
    }
    return providers;
  }
  const config = readJsonFile<{ providers?: Provider[] }>(
    PROVIDERS_CONFIG_PATH,
  );
  if (config && !Array.isArray(config.providers)) {
    throw new FileProblem("Invalid providers.json");
  }
  return config?.providers;
}

function parseBalanceNumber(balanceText: string): number | null {
  const match = balanceText.match(/-?\d[\d,]*(?:\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0].replace(/,/g, ""));
  return Number.isFinite(num) ? num : null;
}

function formatManualKeyBalance({ key }: ActiveAccount): string | null {
  const left = key?.balance?.left;
  if (typeof left !== "number" || !Number.isFinite(left)) return null;
  const symbol = key?.balance?.currency?.toLowerCase() === "cny" ? "¥" : "$";
  return `${symbol}${left.toFixed(2)}`;
}

function hasReset(window: QuotaWindow, nowMs: number) {
  const resetMs = timestamp(window.resetsAt);
  return resetMs !== undefined && resetMs <= nowMs;
}

function resolveBalance(quota: Quota | undefined, nowMs: number) {
  const wallets = (quota?.windows ?? []).filter(
    (w): w is QuotaWindow & { balance: number } => Number.isFinite(w.balance),
  );
  const wallet = wallets.find((w) => !hasReset(w, nowMs)) ?? wallets[0];
  const expired = wallet ? hasReset(wallet, nowMs) : false;

  // Prefer the exact currency/unit string supplied by Magpie.
  const direct = quota?.balance?.trim();
  if (direct) return { value: direct, expired };

  if (!wallet) return;
  const formatted = Number.isInteger(wallet.balance)
    ? String(wallet.balance)
    : wallet.balance.toFixed(2);
  return {
    value: `${formatted} ${wallet.unit ?? ""}`.trim(),
    expired,
  };
}

function computePercentageQuota(
  windows: QuotaWindow[] | undefined,
  nowMs: number,
  displayMode: QuotaDisplayMode,
): Reading | null {
  const valid = (windows ?? []).filter(
    (w): w is QuotaWindow & { used: number } =>
      typeof w.used === "number" && Number.isFinite(w.used),
  );

  if (valid.length === 0) return null;

  // Primary windows are those without `aside: true` (e.g., Total credits, 5 hours, 7 days).
  const primary = valid.filter((w) => !w.aside);
  const pool = primary.length > 0 ? primary : valid;

  const nonExpired = pool.filter((w) => !hasReset(w, nowMs));
  const activePool = nonExpired.length > 0 ? nonExpired : pool;

  // Pick the bottleneck window (highest used => lowest remaining).
  let chosen = activePool[0];
  for (const w of activePool) {
    if (w.used > chosen.used) {
      chosen = w;
    }
  }

  const usedPct = Math.max(0, Math.min(100, chosen.used));
  const remainingPct = 100 - usedPct;
  const shownPct = displayMode === "used" ? usedPct : remainingPct;

  return {
    kind: "percentage",
    fraction: shownPct / 100,
    remainingFraction: remainingPct / 100,
    value: `${Math.round(shownPct)}%`,
    expired: hasReset(chosen, nowMs),
  };
}

const UNKNOWN: Reading = { kind: "unknown", value: "—" };

function isValidWindow(w: QuotaWindow) {
  return (
    w &&
    typeof w === "object" &&
    !Array.isArray(w) &&
    (w.used == null || Number.isFinite(w.used)) &&
    (w.balance == null || Number.isFinite(w.balance)) &&
    (w.unit == null || typeof w.unit === "string") &&
    (w.aside == null || typeof w.aside === "boolean") &&
    (w.resetsAt == null ||
      w.resetsAt === "" ||
      timestamp(w.resetsAt) !== undefined)
  );
}

function getReading(
  provider: Provider,
  account: ActiveAccount,
  quotas: Quotas,
  displayMode: QuotaDisplayMode,
  nowMs: number,
) {
  const record = pickQuotaRecord(provider.id, account, quotas);
  const quota = record?.quota;
  const readAt = record && readingTime(record);
  const windows = quota?.windows;
  if (
    windows != null &&
    (!Array.isArray(windows) || !windows.every(isValidWindow))
  ) {
    throw new Error("Invalid quota windows");
  }
  const reported = resolveBalance(quota, nowMs);
  const balance = reported?.value ?? formatManualKeyBalance(account);
  const percentage = computePercentageQuota(windows, nowMs, displayMode);
  let reading = UNKNOWN;
  if (balance && (provider.billingKind === "payg" || !percentage)) {
    const numeric = parseBalanceNumber(balance);
    const isZeroBalance = numeric !== null && numeric <= 0;
    reading = {
      kind: "balance",
      fraction: isZeroBalance ? 0 : undefined,
      isZeroBalance,
      value: balance,
      manual: !reported,
      expired: reported?.expired,
      readAt: reported ? readAt : undefined,
    };
  } else if (percentage) {
    reading = { ...percentage, readAt };
  }
  return { reading, icon: quota?.icon };
}

function freshness(reading: Reading, now: number, problem?: string) {
  const { readAt, manual, expired } = reading;
  const updated = manual
    ? "Manual balance in Magpie"
    : readAt === undefined
      ? "Update time unavailable"
      : `Updated ${new Date(readAt).toLocaleString()}`;
  if (reading.kind === "unknown") {
    return {
      isStale: !!problem,
      tooltip: problem ?? "No quota for the active account yet",
    };
  }
  if (problem)
    return {
      isStale: true,
      tooltip: `${problem} · Last known reading · ${updated}`,
    };
  if (expired)
    return { isStale: true, tooltip: `Quota window has reset · ${updated}` };
  if (!manual && (readAt === undefined || now - readAt >= STALE_AFTER_MS)) {
    return { isStale: true, tooltip: `Stale reading · ${updated}` };
  }
  return { isStale: false, tooltip: updated };
}

interface CachedReading {
  reading: Reading;
  cachedAt: number;
}

/** Keep only display values in memory, scoped to this widget and selection. */
export function createQuotaReader() {
  let previous = new Map<string, CachedReading>();
  return function loadMagpieQuotas(
    displayMode: QuotaDisplayMode = "remaining",
    now = Date.now(),
  ): MagpieSnapshot {
    let providers: Provider[] | undefined;
    try {
      providers = readProviders();
    } catch (err) {
      // Without the provider state we cannot verify the active identity.
      previous.clear();
      return {
        items: [],
        hasConfigDir: true,
        needsRetry: true,
        error:
          err instanceof FileProblem ? err.message : "Cannot load providers",
      };
    }
    const connected = providers
      ?.filter(
        (p) =>
          p &&
          typeof p.id === "string" &&
          p.id.trim() &&
          p.off !== true &&
          p.ready !== false,
      )
      .slice(0, 12);
    if (!connected?.length) {
      previous.clear();
      return {
        items: [],
        hasConfigDir: !!providers || fs.existsSync(MAGPIE_CONFIG_DIR),
      };
    }
    let quotas: Quotas | undefined;
    let fileProblem: string | undefined;
    try {
      quotas = readJsonFile<Quotas>(QUOTAS_PATH);
      if (!quotas) fileProblem = "quotas.json is missing";
    } catch (err) {
      fileProblem =
        err instanceof FileProblem ? err.message : "Cannot load quotas";
    }

    const next = new Map<string, CachedReading>();
    const items: ProviderQuotaItem[] = [];
    let failure = fileProblem;
    for (const p of connected) {
      let iconKey = typeof p.icon === "string" ? p.icon : undefined;
      let identity: string | undefined;
      let reading = UNKNOWN;
      let problem = fileProblem;
      try {
        const account = activeAccount(p);
        if (account) {
          // An anonymous reading or a key with no ID cannot be safely replayed.
          if (account.key ? account.key.id : account.user) {
            identity = JSON.stringify([
              p.id,
              account.user,
              account.key?.id,
              displayMode,
            ]);
          }
          const result = getReading(p, account, quotas ?? {}, displayMode, now);
          reading = result.reading;
          if (!iconKey && typeof result.icon === "string")
            iconKey = result.icon;
          if (reading.manual) problem = undefined;
        }
      } catch {
        problem = "Invalid Magpie data for this provider";
        failure = problem;
      }
      let cachedEntry: CachedReading | undefined;
      if (problem && identity) {
        const cached = previous.get(identity);
        if (cached && now - cached.cachedAt < FALLBACK_CACHE_TTL_MS) {
          reading = cached.reading;
          cachedEntry = cached;
        } else {
          reading = UNKNOWN;
        }
      } else if (identity && reading.kind !== "unknown") {
        cachedEntry = { reading, cachedAt: now };
      }
      if (identity && cachedEntry) next.set(identity, cachedEntry);
      items.push({
        id: p.id,
        name:
          typeof p.name === "string" && p.name.trim() ? p.name.trim() : p.id,
        iconKey,
        ...reading,
        ...freshness(reading, now, problem),
      });
    }
    previous = next;
    if (failure && !items.some((item) => item.kind !== "unknown")) {
      return {
        items: [],
        hasConfigDir: true,
        error: failure,
        needsRetry: true,
      };
    }
    return { items, hasConfigDir: true, needsRetry: !!failure };
  };
}
