import { LocalStorage } from "@raycast/api";
import type { Account, ManualOverride, ProviderId, ProviderUsage } from "../types";

const CACHE_KEY_PREFIX = "ai-limit:provider:";
const BACKOFF_KEY_PREFIX = "ai-limit:backoff:";
const MANUAL_KEY = "ai-limit:manual-overrides";
const FINGERPRINT_KEY_PREFIX = "ai-limit:fingerprint:";
const ACCOUNTS_KEY = "ai-limit:accounts";
const WIDGET_ACCOUNTS_KEY = "ai-limit:widget-accounts";

export interface CachedProviderEntry {
  usage: ProviderUsage;
  cachedAt: number;
}

/** `key` is an account key: the provider id for the default account, `<provider>:<id>` for added accounts. */
export async function getCachedProvider(key: string): Promise<CachedProviderEntry | null> {
  try {
    const raw = await LocalStorage.getItem<string>(`${CACHE_KEY_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedProviderEntry;
    if (!parsed?.usage || typeof parsed.cachedAt !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function setCachedProvider(key: string, usage: ProviderUsage): Promise<void> {
  try {
    const entry: CachedProviderEntry = {
      usage,
      cachedAt: Date.now(),
    };
    await LocalStorage.setItem(`${CACHE_KEY_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignore storage write failures
  }
}

export async function clearCachedProvider(key: string): Promise<void> {
  await LocalStorage.removeItem(`${CACHE_KEY_PREFIX}${key}`);
  await LocalStorage.removeItem(`${BACKOFF_KEY_PREFIX}${key}`);
}

export async function getBackoffUntil(key: string): Promise<number> {
  try {
    const raw = await LocalStorage.getItem<string>(`${BACKOFF_KEY_PREFIX}${key}`);
    if (!raw) return 0;
    const ts = Number(raw);
    return Number.isFinite(ts) ? ts : 0;
  } catch {
    return 0;
  }
}

export async function setBackoff(key: string, durationMs: number): Promise<void> {
  try {
    const until = Date.now() + durationMs;
    await LocalStorage.setItem(`${BACKOFF_KEY_PREFIX}${key}`, String(until));
  } catch {
    // Ignore storage write failures
  }
}

export async function clearBackoff(key: string): Promise<void> {
  try {
    await LocalStorage.removeItem(`${BACKOFF_KEY_PREFIX}${key}`);
  } catch {
    // Ignore
  }
}

/**
 * Drops the cached reading and backoff of an account when the credentials it is read with change
 * (new token, account id, CLI toggle), so a previous account's quota is never shown as current.
 */
export async function syncCredentialFingerprint(key: string, fingerprint: string): Promise<void> {
  try {
    const stored = await LocalStorage.getItem<string>(`${FINGERPRINT_KEY_PREFIX}${key}`);
    if (stored === fingerprint) return;
    if (stored !== undefined) await clearCachedProvider(key);
    await LocalStorage.setItem(`${FINGERPRINT_KEY_PREFIX}${key}`, fingerprint);
  } catch {
    // Ignore storage failures
  }
}

export async function getManualOverrides(): Promise<Record<string, ManualOverride>> {
  try {
    const raw = await LocalStorage.getItem<string>(MANUAL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ManualOverride>;
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export async function saveManualOverride(override: ManualOverride): Promise<void> {
  const existing = await getManualOverrides();
  existing[override.accountKey ?? override.providerId] = override;
  await LocalStorage.setItem(MANUAL_KEY, JSON.stringify(existing));
}

export async function deleteManualOverride(key: string): Promise<void> {
  const existing = await getManualOverrides();
  delete existing[key];
  await LocalStorage.setItem(MANUAL_KEY, JSON.stringify(existing));
}

// ---------------------------------------------------------------------------
// Additional accounts
// ---------------------------------------------------------------------------

export async function getAccounts(): Promise<Account[]> {
  try {
    const raw = await LocalStorage.getItem<string>(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Account[];
    return Array.isArray(parsed) ? parsed.filter((a) => a && typeof a.key === "string") : [];
  } catch {
    return [];
  }
}

export async function saveAccount(account: Account): Promise<void> {
  const accounts = await getAccounts();
  const idx = accounts.findIndex((a) => a.key === account.key);
  if (idx >= 0) accounts[idx] = account;
  else accounts.push(account);
  await LocalStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  await clearCachedProvider(account.key);
}

export async function deleteAccount(key: string): Promise<void> {
  const accounts = await getAccounts();
  await LocalStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts.filter((a) => a.key !== key)));
  await clearCachedProvider(key);
  await LocalStorage.removeItem(`${FINGERPRINT_KEY_PREFIX}${key}`);
  await deleteManualOverride(key);
  const active = await getWidgetAccounts();
  for (const id of Object.keys(active) as ProviderId[]) {
    if (active[id] === key) delete active[id];
  }
  await LocalStorage.setItem(WIDGET_ACCOUNTS_KEY, JSON.stringify(active));
}

/** Per provider, the single account key shown in widgets. A provider that is absent shows all its accounts. */
export async function getWidgetAccounts(): Promise<Partial<Record<ProviderId, string>>> {
  try {
    const raw = await LocalStorage.getItem<string>(WIDGET_ACCOUNTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Record<ProviderId, string>>;
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export async function setWidgetAccount(providerId: ProviderId, accountKey: string | undefined): Promise<void> {
  const active = await getWidgetAccounts();
  if (accountKey) active[providerId] = accountKey;
  else delete active[providerId];
  await LocalStorage.setItem(WIDGET_ACCOUNTS_KEY, JSON.stringify(active));
}
