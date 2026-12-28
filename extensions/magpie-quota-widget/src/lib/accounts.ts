interface ProviderLogin {
  user?: string;
  active?: boolean;
  on?: boolean;
}

interface ProviderKey {
  id?: string;
  active?: boolean;
  on?: boolean;
  balance?: { left?: number | null; currency?: string };
}

export interface Provider {
  id: string;
  name?: string;
  icon?: string;
  off?: boolean;
  ready?: boolean;
  billingKind?: string;
  keyList?: ProviderKey[];
  account?: { user?: string; logins?: ProviderLogin[] };
}

export interface QuotaWindow {
  used?: number;
  resetsAt?: string | number | null;
  aside?: boolean;
  balance?: number;
  unit?: string;
}

interface QuotaRecord {
  at?: string | number;
  quota: {
    provider?: string;
    user?: string;
    keyId?: string;
    icon?: string;
    windows?: QuotaWindow[];
    balance?: string;
    readAt?: string | number;
  };
}

export type Quotas = Record<string, QuotaRecord>;
export type Quota = QuotaRecord["quota"];

export interface ActiveAccount {
  user: string;
  key?: ProviderKey;
  otherKeyIds: Set<string>;
}

function normalizeUser(value?: string) {
  return value?.trim().toLowerCase() ?? "";
}

/** An ambiguous or disabled selection must never turn into an unrestricted lookup. */
export function activeAccount(provider: Provider): ActiveAccount | null {
  if (
    provider.account != null &&
    (typeof provider.account !== "object" || Array.isArray(provider.account))
  ) {
    throw new Error("Invalid provider account");
  }
  const logins = provider.account?.logins ?? [];
  const enabled = logins.filter(
    (login) => login.on !== false && login.active !== false,
  );
  const active = enabled.filter((login) => login.active === true);
  if (active.length > 1) return null;
  const user = normalizeUser(
    active.length ? active[0].user : provider.account?.user,
  );
  if (
    logins.length &&
    (!user || !enabled.some((login) => normalizeUser(login.user) === user))
  ) {
    return null;
  }

  const keys = provider.keyList ?? [];
  const selected = keys.filter(
    (key) => key.on !== false && key.active === true,
  );
  // Older Magpie versions can omit the active flag on a single key.
  if (keys.length === 1 && keys[0].on !== false && keys[0].active == null) {
    selected.push(keys[0]);
  }
  if (!user && (keys.length || provider.account) && selected.length !== 1)
    return null;
  const key = selected.length === 1 ? selected[0] : undefined;
  if (key?.id != null && typeof key.id !== "string") {
    throw new Error("Invalid provider key ID");
  }
  const otherKeyIds = new Set<string>();
  for (const candidate of keys) {
    if (
      typeof candidate?.id === "string" &&
      candidate.id &&
      candidate.id !== key?.id
    ) {
      otherKeyIds.add(candidate.id.toLowerCase());
    }
  }
  return { user, key, otherKeyIds };
}

export function timestamp(value?: string | number | null): number | undefined {
  if (typeof value === "string" && /^\d{10}(\d{3})?$/.test(value))
    value = Number(value);
  if (typeof value !== "string" && typeof value !== "number") return;
  const ms =
    typeof value === "string"
      ? Date.parse(value)
      : value < 1e12
        ? value * 1000
        : value;
  return Number.isFinite(new Date(ms).getTime()) ? ms : undefined;
}

export function readingTime(record: QuotaRecord) {
  return timestamp(record.quota.readAt) ?? timestamp(record.at);
}

// Magpie stores key balances as "provider/balance <16 hex digits>".
// The key list contains the first ten digits of that identifier.
function matchesAccount(account: ActiveAccount, quota: Quota, suffix: string) {
  const user = normalizeUser(quota.user);
  const keyId = account.key?.id;
  if (user && user !== account.user) return false;
  if (quota.keyId != null && (!keyId || quota.keyId !== keyId)) return false;

  if (/^balance /i.test(suffix)) {
    const balance = /^balance ([0-9a-f]{16})$/i.exec(suffix);
    return (
      !!balance &&
      !!keyId &&
      /^[0-9a-f]{10}$/i.test(keyId) &&
      balance[1].toLowerCase().startsWith(keyId.toLowerCase())
    );
  }
  const normalizedSuffix = suffix.toLowerCase();
  if (
    account.otherKeyIds.has(normalizedSuffix) &&
    (!keyId || normalizedSuffix !== keyId.toLowerCase())
  ) {
    return false;
  }
  if (
    /^[0-9a-f]{10}$/i.test(suffix) &&
    normalizeUser(suffix) !== account.user &&
    (!keyId || normalizedSuffix !== keyId.toLowerCase())
  ) {
    return false;
  }
  if (quota.keyId != null || user) return true;
  if (keyId && suffix === keyId) return true;
  if (account.user) return normalizeUser(suffix) === account.user;
  // Even a single cached record can belong to a previous login. Its key
  // can carry the only identity marker when quota.user is absent.
  return !account.key && suffix === "";
}

export function pickQuotaRecord(
  providerId: string,
  account: ActiveAccount,
  quotas: Quotas,
): QuotaRecord | undefined {
  const prefix = `${providerId}/`;
  let latest: QuotaRecord | undefined;
  let latestTime = -Infinity;
  for (const [key, record] of Object.entries(quotas)) {
    const recordObj =
      record && typeof record === "object" && !Array.isArray(record)
        ? record
        : undefined;
    const quota = recordObj?.quota;
    const validQuota =
      !!quota && typeof quota === "object" && !Array.isArray(quota);
    const scoped = key.startsWith(prefix);
    if (
      !scoped &&
      (key.includes("/") || !validQuota || quota.provider !== providerId)
    ) {
      continue;
    }

    const suffix = scoped
      ? key.slice(prefix.length)
      : key === providerId
        ? ""
        : key;
    if (!validQuota) {
      if (matchesAccount(account, {}, suffix)) {
        throw new Error("Invalid quota record");
      }
      continue;
    }
    if (quota.provider && quota.provider !== providerId) continue;
    if (!matchesAccount(account, quota, suffix)) continue;
    // An older provider without login/key metadata can have a single unscoped
    // reading. There is no safe way to choose between multiple such records.
    if (latest && !account.user && !account.key) return;

    const time = readingTime(record) ?? -Infinity;
    if (!latest || time > latestTime) {
      latest = record;
      latestTime = time;
    }
  }
  return latest;
}
