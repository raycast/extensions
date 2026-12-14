import { Image } from "@raycast/api";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { resolveProviderIcon } from "./icons";

export const MAGPIE_CONFIG_DIR = path.join(os.homedir(), ".config", "magpie");
export const MAGPIE_CACHE_DIR = path.join(os.homedir(), ".cache", "magpie");

const PROVIDERS_STATE_PATH = path.join(
  MAGPIE_CACHE_DIR,
  "providers-state.json",
);
const PROVIDERS_CONFIG_PATH = path.join(MAGPIE_CONFIG_DIR, "providers.json");
const QUOTAS_PATH = path.join(MAGPIE_CONFIG_DIR, "quotas.json");

export type QuotaDisplayMode = "remaining" | "used";

interface ProviderLogin {
  user?: string;
  active?: boolean;
  on?: boolean;
}

interface ProviderKeyEntry {
  active?: boolean;
  on?: boolean;
  balance?: {
    left?: number | null;
    currency?: string;
  };
}

interface ProviderStateEntry {
  id: string;
  name?: string;
  icon?: string;
  off?: boolean;
  ready?: boolean;
  billingKind?: string;
  key?: { set?: boolean };
  keyList?: ProviderKeyEntry[];
  account?: {
    user?: string;
    logins?: ProviderLogin[];
  };
}

interface ProvidersStateFile {
  providers?: {
    providers?: ProviderStateEntry[];
  };
}

interface ProvidersConfigFile {
  providers?: Array<{
    id: string;
    name?: string;
    icon?: string;
    off?: boolean;
  }>;
}

interface QuotaWindow {
  name?: string;
  used?: number;
  resetsAt?: string;
  aside?: boolean;
  balance?: number;
  unit?: string;
}

interface QuotaRecord {
  at?: string;
  quota?: {
    provider?: string;
    name?: string;
    icon?: string;
    user?: string;
    windows?: QuotaWindow[];
    balance?: string;
    readAt?: string;
  };
}

export interface ProviderQuotaItem {
  id: string;
  name: string;
  icon: Image.ImageLike;
  kind: "percentage" | "balance" | "unknown";
  fraction?: number;
  remainingFraction?: number;
  isZeroBalance?: boolean;
  value: string;
  isStale: boolean;
}

export interface MagpieSnapshot {
  items: ProviderQuotaItem[];
  hasConfigDir: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function readJsonFile<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function normalizeIdentity(value?: string): string {
  return (value ?? "").trim().toLowerCase();
}

function pickQuotaRecord(
  providerId: string,
  activeUser: string | undefined,
  quotas: Record<string, QuotaRecord> | null,
): QuotaRecord | null {
  if (!quotas) return null;

  const prefix = `${providerId}/`;
  const candidates: Array<{ key: string; record: QuotaRecord }> = [];

  for (const [key, record] of Object.entries(quotas)) {
    if (!record?.quota) continue;
    if (key.startsWith(prefix) || record.quota.provider === providerId) {
      candidates.push({ key, record });
    }
  }

  if (candidates.length === 0) return null;

  // Prefer the currently active account for multi-account providers.
  const targetUser = normalizeIdentity(activeUser);
  if (targetUser) {
    const activeMatch = candidates.find(({ key, record }) => {
      const keySuffix = key.startsWith(prefix) ? key.slice(prefix.length) : "";
      return (
        normalizeIdentity(record.quota?.user) === targetUser ||
        normalizeIdentity(keySuffix) === targetUser
      );
    });
    if (activeMatch) return activeMatch.record;
  }

  // Fallback: take the most recently updated entry.
  candidates.sort((a, b) => {
    const timeA = a.record.at ?? a.record.quota?.readAt ?? "";
    const timeB = b.record.at ?? b.record.quota?.readAt ?? "";
    return timeB.localeCompare(timeA);
  });

  return candidates[0].record;
}

function parseBalanceNumber(balanceText: string): number | null {
  const match = balanceText.match(/-?\d[\d,]*(?:\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0].replace(/,/g, ""));
  return Number.isFinite(num) ? num : null;
}

function formatManualKeyBalance(keyList?: ProviderKeyEntry[]): string | null {
  if (!Array.isArray(keyList) || keyList.length === 0) return null;
  const target =
    keyList.find((k) => k.active && k.balance?.left != null) ??
    keyList.find((k) => k.balance?.left != null);
  const left = target?.balance?.left;
  if (typeof left !== "number" || !Number.isFinite(left)) return null;
  const symbol = target?.balance?.currency?.toLowerCase() === "cny" ? "¥" : "$";
  return `${symbol}${left.toFixed(2)}`;
}

function resolveBalanceText(
  quota: QuotaRecord["quota"] | undefined,
  manualKeyBalance: string | null,
): string | null {
  // 1. Direct balance string reported by Magpie (already includes exact currency/unit, e.g. "¥5.60", "$12.34").
  const direct = quota?.balance?.trim();
  if (direct) return direct;

  // 2. Prepaid wallet window with explicit balance + unit.
  const walletWindow = (quota?.windows ?? []).find(
    (w) => typeof w.balance === "number" && Number.isFinite(w.balance),
  );
  if (walletWindow && typeof walletWindow.balance === "number") {
    const formatted = Number.isInteger(walletWindow.balance)
      ? String(walletWindow.balance)
      : walletWindow.balance.toFixed(2);
    return `${formatted}${walletWindow.unit ? ` ${walletWindow.unit}` : ""}`.trim();
  }

  // 3. Manual key balance configured in Magpie.
  return manualKeyBalance;
}

function computePercentageQuota(
  windows: QuotaWindow[] | undefined,
  nowMs: number,
  displayMode: QuotaDisplayMode,
): {
  fraction: number;
  remainingFraction: number;
  value: string;
  isStale: boolean;
} | null {
  const valid = (windows ?? []).filter(
    (w): w is QuotaWindow & { used: number } =>
      typeof w.used === "number" && Number.isFinite(w.used),
  );

  if (valid.length === 0) return null;

  // Primary windows are those without `aside: true` (e.g., Total credits, 5 hours, 7 days).
  const primary = valid.filter((w) => !w.aside);
  const pool = primary.length > 0 ? primary : valid;

  const isExpired = (w: QuotaWindow): boolean => {
    if (!w.resetsAt) return false;
    const resetMs = Date.parse(w.resetsAt);
    return Number.isFinite(resetMs) && resetMs < nowMs;
  };

  const nonExpired = pool.filter((w) => !isExpired(w));
  const activePool = nonExpired.length > 0 ? nonExpired : pool;

  // Pick the bottleneck window (highest used => lowest remaining).
  let chosen = activePool[0];
  for (const w of activePool) {
    if (w.used > chosen.used) {
      chosen = w;
    }
  }

  const usedPct = clamp(chosen.used, 0, 100);
  const remainingPct = clamp(100 - usedPct, 0, 100);
  const shownPct = displayMode === "used" ? usedPct : remainingPct;
  const stale = isExpired(chosen);

  return {
    fraction: shownPct / 100,
    remainingFraction: remainingPct / 100,
    value: `${Math.round(shownPct)}%`,
    isStale: stale,
  };
}

export function loadMagpieQuotas(
  displayMode: QuotaDisplayMode = "remaining",
): MagpieSnapshot {
  const hasConfigDir = fs.existsSync(MAGPIE_CONFIG_DIR);
  if (!hasConfigDir) {
    return { items: [], hasConfigDir: false };
  }

  const stateFile = readJsonFile<ProvidersStateFile>(PROVIDERS_STATE_PATH);
  const configFile = readJsonFile<ProvidersConfigFile>(PROVIDERS_CONFIG_PATH);
  const quotasFile = readJsonFile<Record<string, QuotaRecord>>(QUOTAS_PATH);

  const nowMs = Date.now();
  const stateProviders = stateFile?.providers?.providers;

  type NormalizedProvider = {
    id: string;
    name: string;
    iconKey?: string;
    activeUser?: string;
    billingKind?: string;
    manualKeyBalance: string | null;
  };

  const connected: NormalizedProvider[] = [];

  if (Array.isArray(stateProviders) && stateProviders.length > 0) {
    for (const p of stateProviders) {
      if (!p.id || p.off === true || p.ready === false) continue;
      const activeLogin = p.account?.logins?.find((l) => l.active)?.user;
      connected.push({
        id: p.id,
        name: p.name?.trim() || p.id,
        iconKey: p.icon,
        activeUser: activeLogin || p.account?.user,
        billingKind: p.billingKind,
        manualKeyBalance: formatManualKeyBalance(p.keyList),
      });
    }
  } else if (Array.isArray(configFile?.providers)) {
    for (const p of configFile.providers) {
      if (!p.id || p.off === true) continue;
      connected.push({
        id: p.id,
        name: p.name?.trim() || p.id,
        iconKey: p.icon,
        manualKeyBalance: null,
      });
    }
  }

  const items: ProviderQuotaItem[] = connected.slice(0, 12).map((provider) => {
    const quotaRecord = pickQuotaRecord(
      provider.id,
      provider.activeUser,
      quotasFile,
    );
    const quota = quotaRecord?.quota;
    const displayName = provider.name || quota?.name || provider.id;
    const iconKey = provider.iconKey || quota?.icon;
    const icon = resolveProviderIcon(iconKey, provider.id);

    const balanceText = resolveBalanceText(quota, provider.manualKeyBalance);
    const percentage = computePercentageQuota(
      quota?.windows,
      nowMs,
      displayMode,
    );

    // Pay-as-you-go providers (or providers with only a balance) display balance aligned with Magpie's unit.
    if (
      (provider.billingKind === "payg" && balanceText) ||
      (!percentage && balanceText)
    ) {
      const numericBalance = parseBalanceNumber(balanceText);
      const isZeroBalance = numericBalance !== null && numericBalance <= 0;
      return {
        id: provider.id,
        name: displayName,
        icon,
        kind: "balance",
        fraction: isZeroBalance ? 0 : undefined,
        isZeroBalance,
        value: balanceText,
        isStale: false,
      };
    }

    if (percentage) {
      return {
        id: provider.id,
        name: displayName,
        icon,
        kind: "percentage",
        fraction: percentage.fraction,
        remainingFraction: percentage.remainingFraction,
        value: percentage.value,
        isStale: percentage.isStale,
      };
    }

    return {
      id: provider.id,
      name: displayName,
      icon,
      kind: "unknown",
      fraction: undefined,
      value: "—",
      isStale: false,
    };
  });

  return { items, hasConfigDir: true };
}
