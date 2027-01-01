import {
  CountSnapshot,
  readCachedCount,
  readGitHubRetryTime,
  saveCachedCount,
  saveGitHubRetryTime,
} from "./count-cache";
import { providers } from "./platforms";
import { RateLimitError } from "./platforms/http";
import { Account, CountError, Credentials } from "./platforms/platform";

const sharedCacheLifetime = 60_000;

export enum CountStatus {
  Current,
  Stale,
  Unavailable,
}

export type AccountCount =
  | { status: CountStatus.Current; count: CountSnapshot }
  | { status: CountStatus.Stale; count: CountSnapshot; error: string }
  | { status: CountStatus.Unavailable; error: string };

export enum RefreshMode {
  Automatic,
  Manual,
}

export function getCountSnapshot(result?: AccountCount): CountSnapshot | undefined {
  return result && result.status !== CountStatus.Unavailable ? result.count : undefined;
}

async function loadCount(account: Account, credentials: Credentials, mode: RefreshMode): Promise<AccountCount> {
  const { key } = account;
  const previous = readCachedCount(key);
  const startedAt = Date.now();
  if (mode === RefreshMode.Automatic && previous && startedAt - previous.updatedAt < sharedCacheLifetime) {
    return { status: CountStatus.Current, count: previous };
  }

  try {
    const retryAt = account.platform === "github" ? readGitHubRetryTime() : undefined;
    if (retryAt) {
      throw new RateLimitError(retryAt);
    }

    const value = await providers[account.platform].count(account, credentials);
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
      throw new CountError("Count unavailable");
    }

    const latest = readCachedCount(key);
    if (latest && latest.updatedAt > startedAt) {
      return { status: CountStatus.Current, count: latest };
    }

    const count = { value, updatedAt: startedAt };
    saveCachedCount(key, count);
    return { status: CountStatus.Current, count };
  } catch (error) {
    if (account.platform === "github" && error instanceof RateLimitError && error.retryAt) {
      saveGitHubRetryTime(error.retryAt);
    }

    const fallback = readCachedCount(key) ?? previous;
    const message = error instanceof CountError ? error.message : "Could not load count";
    console.warn("Count refresh incomplete", {
      platform: account.platform,
      account: account.label,
      reason: message,
      usingCachedCount: Boolean(fallback),
    });
    return fallback
      ? { status: CountStatus.Stale, count: fallback, error: message }
      : { status: CountStatus.Unavailable, error: message };
  }
}

export async function loadCounts(
  accounts: Account[],
  credentials: Credentials,
  mode: RefreshMode,
): Promise<ReadonlyMap<string, AccountCount>> {
  const results = await Promise.all(
    accounts.map(async (account) => [account.key, await loadCount(account, credentials, mode)] as const),
  );
  return new Map(results);
}
