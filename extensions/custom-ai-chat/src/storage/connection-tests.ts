import { environment, getPreferenceValues } from "@raycast/api";
import fs from "node:fs/promises";
import path from "node:path";
import { isRecord } from "../lib/guards";

const FILE_NAME = "connection-tests.json";
export const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

// Serialize read-modify-write within this process and write atomically.
let writeQueue: Promise<void> = Promise.resolve();

interface TtlPreference {
  testTTL?: string;
}

const TTL_VALUES: Record<string, number> = {
  "1h": 60 * 60 * 1000,
  "6h": 6 * 60 * 60 * 1000,
  "12h": 12 * 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "3d": 3 * 24 * 60 * 60 * 1000,
};

/** Read the user-configured test validity window, falling back to 24h. */
export function getTestTTL(): number {
  try {
    const { testTTL } = getPreferenceValues<TtlPreference>();
    return TTL_VALUES[testTTL ?? ""] ?? DEFAULT_TTL_MS;
  } catch {
    return DEFAULT_TTL_MS;
  }
}

export interface CachedTest {
  ok: boolean;
  testedAt: number;
}

export type TestCache = Record<string, CachedTest>;

function getPath(): string {
  return path.join(environment.supportPath, FILE_NAME);
}

export async function loadTestCache(): Promise<TestCache> {
  try {
    const raw = await fs.readFile(getPath(), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return {};
    }
    const result: TestCache = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (
        isRecord(value) &&
        typeof value.ok === "boolean" &&
        typeof value.testedAt === "number" &&
        Number.isFinite(value.testedAt)
      ) {
        result[key] = { ok: value.ok, testedAt: value.testedAt };
      }
    }
    return result;
  } catch {
    return {};
  }
}

export async function saveTestCache(cache: TestCache): Promise<void> {
  const target = getPath();
  const temp = `${target}.${process.pid}.tmp`;
  await fs.mkdir(environment.supportPath, { recursive: true });
  try {
    await fs.writeFile(temp, JSON.stringify(cache, null, 2), "utf8");
    await fs.rename(temp, target);
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Run a read-modify-write against the cache atomically within this process. */
async function mutateCache(mutate: (cache: TestCache) => void): Promise<void> {
  const task = writeQueue.then(async () => {
    const cache = await loadTestCache();
    mutate(cache);
    await saveTestCache(cache);
  });
  writeQueue = task.catch(() => undefined);
  await task;
}

/** Remove a single model's cached test result (e.g. after the model is deleted). */
export async function deleteTestResult(key: string): Promise<void> {
  await mutateCache((cache) => {
    delete cache[key];
  });
}

/**
 * Record a batch of connection results into the cache (each with a fresh testedAt).
 * Returns a fresh copy of the updated cache for callers that need to read it back.
 */
export async function recordTestResults(results: Array<{ key: string; ok: boolean }>): Promise<TestCache> {
  const now = Date.now();
  let snapshot: TestCache = {};
  await mutateCache((cache) => {
    for (const { key, ok } of results) {
      cache[key] = { ok, testedAt: now };
    }
    snapshot = { ...cache };
  });
  return snapshot;
}

/** Returns true if the cached result is missing or older than ttlMs. */
export function isStale(cached: CachedTest | undefined, ttlMs: number = DEFAULT_TTL_MS): boolean {
  return !cached || Date.now() - cached.testedAt > ttlMs;
}

/** Record a connection result from an actual chat request. Never throws. */
export async function markTested(key: string, ok: boolean): Promise<void> {
  try {
    await mutateCache((cache) => {
      cache[key] = { ok, testedAt: Date.now() };
    });
  } catch {
    // Best-effort only — recording a test must not break chatting.
  }
}
