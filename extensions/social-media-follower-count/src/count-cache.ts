import { Cache } from "@raycast/api";

export type CountSnapshot = {
  value: number;
  updatedAt: number;
};

const cache = new Cache({ namespace: "account-counts" });

export function readCachedCount(key: string): CountSnapshot | undefined {
  try {
    const stored = cache.get(key);
    const count = stored ? (JSON.parse(stored) as Partial<CountSnapshot> | null) : null;
    if (
      typeof count?.value === "number" &&
      Number.isSafeInteger(count.value) &&
      count.value >= 0 &&
      typeof count.updatedAt === "number" &&
      Number.isFinite(new Date(count.updatedAt).getTime())
    ) {
      return { value: count.value, updatedAt: count.updatedAt };
    }
  } catch {
    return undefined;
  }
}

export function saveCachedCount(key: string, count: CountSnapshot) {
  try {
    cache.set(key, JSON.stringify(count));
  } catch {
    return;
  }
}

const githubRetryKey = "rate-limit:github";

export function readGitHubRetryTime(): number | undefined {
  try {
    const retryAt = Number(cache.get(githubRetryKey));
    if (retryAt > Date.now() && Number.isFinite(new Date(retryAt).getTime())) {
      return retryAt;
    }
  } catch {
    return undefined;
  }
}

export function saveGitHubRetryTime(retryAt: number) {
  try {
    const stored = readGitHubRetryTime();
    cache.set(githubRetryKey, String(Math.max(retryAt, stored ?? 0)));
  } catch {
    return;
  }
}
