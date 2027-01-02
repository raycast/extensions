import { createHash } from "node:crypto";
import {
  PROVIDER_META,
  PROVIDER_ORDER,
  type Account,
  type ExtensionPrefs,
  type ManualOverride,
  type ProviderId,
  type ProviderUsage,
  type QuotaWindow,
} from "../types";
import {
  clearBackoff,
  getAccounts,
  getBackoffUntil,
  getCachedProvider,
  getManualOverrides,
  getWidgetAccounts,
  setBackoff,
  setCachedProvider,
  syncCredentialFingerprint,
} from "../utils/cache";
import { makePercentWindow } from "../utils/format";
import { fetchAntigravityUsage } from "./antigravity";
import { fetchClaudeUsage, type FetchResult } from "./claude";
import { fetchCodexUsage } from "./codex";
import { fetchCopilotUsage } from "./copilot";
import { fetchCursorUsage } from "./cursor";
import { fetchOpenRouterUsage } from "./openrouter";

const FETCHERS: Record<ProviderId, (prefs: ExtensionPrefs) => Promise<FetchResult>> = {
  claude: fetchClaudeUsage,
  codex: fetchCodexUsage,
  cursor: fetchCursorUsage,
  copilot: fetchCopilotUsage,
  antigravity: fetchAntigravityUsage,
  openrouter: fetchOpenRouterUsage,
};

function isProviderEnabled(id: ProviderId, prefs: ExtensionPrefs): boolean {
  switch (id) {
    case "claude":
      return prefs.enableClaude !== false;
    case "codex":
      return prefs.enableCodex !== false;
    case "cursor":
      return prefs.enableCursor !== false;
    case "copilot":
      return prefs.enableCopilot !== false;
    case "antigravity":
      return prefs.enableAntigravity !== false;
    case "openrouter":
      return prefs.enableOpenRouter !== false;
  }
}

function getCacheTtlMs(prefs: ExtensionPrefs): number {
  const mins = Number(prefs.cacheTtlMinutes ?? "5");
  if (!Number.isFinite(mins) || mins < 1) return 5 * 60_000;
  return Math.min(mins, 120) * 60_000;
}

function applyManualOverride(override: ManualOverride): ProviderUsage {
  const meta = PROVIDER_META[override.providerId];
  const windows: QuotaWindow[] = [];

  if (typeof override.balanceUsd === "number" && Number.isFinite(override.balanceUsd)) {
    windows.push({
      id: "manual-balance",
      label: override.primaryLabel?.trim() || "Balance",
      fullLabel: override.primaryLabel?.trim() || "Manual Balance",
      remaining: override.balanceUsd,
      unit: "usd",
      primary: true,
    });
  } else if (typeof override.primaryUsedPercent === "number" && Number.isFinite(override.primaryUsedPercent)) {
    windows.push(
      makePercentWindow({
        id: "manual-primary",
        label: override.primaryLabel?.trim() || "Primary",
        fullLabel: override.primaryLabel?.trim() || "Primary Quota (Manual)",
        usedPercent: override.primaryUsedPercent,
        resetsAt: override.primaryResetsAt,
        primary: true,
      }),
    );
  }

  if (typeof override.secondaryUsedPercent === "number" && Number.isFinite(override.secondaryUsedPercent)) {
    windows.push(
      makePercentWindow({
        id: "manual-secondary",
        label: override.secondaryLabel?.trim() || "Secondary",
        fullLabel: override.secondaryLabel?.trim() || "Secondary Quota (Manual)",
        usedPercent: override.secondaryUsedPercent,
        resetsAt: override.secondaryResetsAt,
      }),
    );
  }

  return {
    ...meta,
    status: "ok",
    source: "manual",
    plan: override.plan?.trim() || "MANUAL",
    windows,
    message: override.note?.trim() || undefined,
    updatedAt: override.updatedAt,
  };
}

interface FetchTarget {
  providerId: ProviderId;
  /** Account key: the provider id for the default account, `<provider>:<id>` for added accounts. */
  key: string;
  account?: Account;
  prefs: ExtensionPrefs;
}

/** Prefs with the account's own credentials in place of the extension-level ones. */
function prefsForAccount(prefs: ExtensionPrefs, account: Account): ExtensionPrefs {
  const token = account.token?.trim() ?? "";
  switch (account.providerId) {
    case "claude":
      return { ...prefs, claudeToken: token };
    case "codex":
      return { ...prefs, codexToken: token, codexAccountId: account.accountId?.trim() ?? "" };
    case "cursor":
      return { ...prefs, cursorToken: token };
    case "copilot":
      return { ...prefs, githubToken: token };
    case "openrouter":
      return { ...prefs, openrouterApiKey: token };
    default:
      return prefs;
  }
}

/** Hash of everything the account is read with; a change invalidates its cache. */
function credentialFingerprint(prefs: ExtensionPrefs): string {
  const parts = [
    prefs.claudeToken,
    prefs.codexToken,
    prefs.codexAccountId,
    prefs.cursorToken,
    prefs.githubToken,
    prefs.openrouterApiKey,
    String(prefs.enableAgyCli !== false),
  ];
  return createHash("sha256")
    .update(parts.map((p) => p?.trim() ?? "").join("\u0000"))
    .digest("hex");
}

function withAccount(usage: ProviderUsage, target: FetchTarget): ProviderUsage {
  return { ...usage, accountKey: target.key, accountLabel: target.account?.label };
}

async function fetchOneTarget(
  target: FetchTarget,
  override: ManualOverride | undefined,
  forceRefresh: boolean,
  ttlMs: number,
): Promise<ProviderUsage> {
  return withAccount(await fetchTargetUsage(target, override, forceRefresh, ttlMs), target);
}

async function fetchTargetUsage(
  target: FetchTarget,
  override: ManualOverride | undefined,
  forceRefresh: boolean,
  ttlMs: number,
): Promise<ProviderUsage> {
  const { providerId: id, key, prefs } = target;

  if (override) {
    return applyManualOverride(override);
  }

  // The `agy` CLI only reports the account that is signed in locally, so extra Antigravity accounts are manual.
  if (target.account && id === "antigravity") {
    return {
      ...PROVIDER_META[id],
      status: "unconfigured",
      windows: [],
      message: "Antigravity has no per-account API. Use **Set Manual Limit** to track this account.",
    };
  }

  await syncCredentialFingerprint(key, credentialFingerprint(prefs));
  const cached = await getCachedProvider(key);
  const now = Date.now();

  if (!forceRefresh && cached && now - cached.cachedAt < ttlMs) {
    return cached.usage;
  }

  const backoffUntil = await getBackoffUntil(key);
  if (!forceRefresh && backoffUntil > now) {
    if (cached && cached.usage.windows.length > 0) {
      return {
        ...cached.usage,
        status: "stale",
        isStale: true,
        message: `Rate-limited earlier; showing cached data until ${new Date(backoffUntil).toLocaleTimeString()}.`,
      };
    }
    return {
      ...PROVIDER_META[id],
      status: "error",
      windows: [],
      message: `Backing off after HTTP 429 until ${new Date(backoffUntil).toLocaleTimeString()}.`,
    };
  }

  const result = await FETCHERS[id](prefs);

  if (result.backoffMs) {
    await setBackoff(key, result.backoffMs);
  } else if (result.usage.status === "ok") {
    await clearBackoff(key);
  }

  if (result.usage.status === "ok") {
    await setCachedProvider(key, result.usage);
    return result.usage;
  }

  // If refresh failed but we have a previous successful snapshot, keep it marked stale
  if (result.usage.status === "error" && cached && cached.usage.status === "ok" && cached.usage.windows.length > 0) {
    return {
      ...cached.usage,
      status: "stale",
      isStale: true,
      message: result.usage.message,
    };
  }

  // Cache unconfigured briefly so root search doesn't spawn CLI calls repeatedly
  if (result.usage.status === "unconfigured") {
    await setCachedProvider(key, result.usage);
  }

  return result.usage;
}

export async function fetchAllProviders(
  prefs: ExtensionPrefs,
  options?: { forceRefresh?: boolean; forWidget?: boolean },
): Promise<ProviderUsage[]> {
  const forceRefresh = options?.forceRefresh === true;
  const ttlMs = getCacheTtlMs(prefs);
  const [overrides, accounts, widgetAccounts] = await Promise.all([
    getManualOverrides(),
    getAccounts(),
    getWidgetAccounts(),
  ]);
  const enabledIds = PROVIDER_ORDER.filter((id) => isProviderEnabled(id, prefs));

  const perProvider = await Promise.all(
    enabledIds.map(async (id) => {
      const targets: FetchTarget[] = [{ providerId: id, key: id, prefs }];
      for (const account of accounts) {
        if (account.providerId === id && account.enabled !== false) {
          targets.push({ providerId: id, key: account.key, account, prefs: prefsForAccount(prefs, account) });
        }
      }

      const usages = await Promise.all(targets.map((t) => fetchOneTarget(t, overrides[t.key], forceRefresh, ttlMs)));

      // Once accounts are added, hide the default row while nothing is signed in locally
      const hasAccounts = usages.length > 1;
      let rows = hasAccounts ? usages.filter((u, i) => i > 0 || u.status !== "unconfigured") : usages;
      if (rows.length === 0) rows = usages;

      const widgetKey = widgetAccounts[id];
      if (options?.forWidget && widgetKey) {
        const picked = rows.filter((u) => u.accountKey === widgetKey);
        if (picked.length > 0) rows = picked;
      }
      return rows;
    }),
  );

  return perProvider.flat();
}
