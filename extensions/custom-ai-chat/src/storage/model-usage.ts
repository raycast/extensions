import { environment } from "@raycast/api";
import fs from "node:fs/promises";
import path from "node:path";
import { isRecord } from "../lib/guards";

const FILE_NAME = "model-usage.json";

// Serialize read-modify-write within this process and write atomically so
// concurrent commands/widgets never observe a half-written file.
let writeQueue: Promise<void> = Promise.resolve();

export interface UsageEntry {
  lastUsedAt: number;
  totalTokens: number;
  count: number;
}

export type UsageStore = Record<string, UsageEntry>;

function getPath(): string {
  return path.join(environment.supportPath, FILE_NAME);
}

export async function loadUsage(): Promise<UsageStore> {
  try {
    const raw = await fs.readFile(getPath(), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return {};
    }
    const result: UsageStore = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (
        isRecord(value) &&
        typeof value.lastUsedAt === "number" &&
        Number.isFinite(value.lastUsedAt) &&
        typeof value.totalTokens === "number" &&
        Number.isFinite(value.totalTokens) &&
        typeof value.count === "number" &&
        Number.isFinite(value.count)
      ) {
        result[key] = {
          lastUsedAt: value.lastUsedAt,
          totalTokens: value.totalTokens,
          count: value.count,
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

export async function saveUsage(store: UsageStore): Promise<void> {
  const target = getPath();
  const temp = `${target}.${process.pid}.tmp`;
  await fs.mkdir(environment.supportPath, { recursive: true });
  try {
    await fs.writeFile(temp, JSON.stringify(store, null, 2), "utf8");
    await fs.rename(temp, target);
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Run a read-modify-write against the store atomically within this process. */
async function mutateUsage(mutate: (store: UsageStore) => void): Promise<void> {
  const task = writeQueue.then(async () => {
    const store = await loadUsage();
    mutate(store);
    await saveUsage(store);
  });
  writeQueue = task.catch(() => undefined);
  await task;
}

/**
 * Mark a model as used at request start. Records lastUsedAt and increments count
 * even when the provider won't report token usage. Never throws — usage stats
 * must not break chatting.
 */
export async function markUsage(modelKey: string): Promise<void> {
  try {
    await mutateUsage((store) => {
      const prev = store[modelKey] ?? { lastUsedAt: 0, totalTokens: 0, count: 0 };
      store[modelKey] = { ...prev, lastUsedAt: Date.now(), count: prev.count + 1 };
    });
  } catch {
    // Best-effort only.
  }
}

/** Add reported token usage to a model's running total. Never throws. */
export async function addTokens(modelKey: string, tokens: number): Promise<void> {
  if (typeof tokens !== "number" || !Number.isFinite(tokens)) {
    return;
  }
  try {
    await mutateUsage((store) => {
      const prev = store[modelKey] ?? { lastUsedAt: Date.now(), totalTokens: 0, count: 0 };
      store[modelKey] = { ...prev, totalTokens: prev.totalTokens + tokens };
    });
  } catch {
    // Best-effort only.
  }
}

/** Group usage entries by provider using the `${providerId}::${modelId}` key format. */
export function aggregateByProvider(store: UsageStore): Record<string, UsageEntry> {
  const result: Record<string, UsageEntry> = {};
  for (const [key, entry] of Object.entries(store)) {
    const providerId = key.split("::")[0];
    if (!providerId) {
      continue;
    }
    const acc = result[providerId] ?? { lastUsedAt: 0, totalTokens: 0, count: 0 };
    acc.lastUsedAt = Math.max(acc.lastUsedAt, entry.lastUsedAt);
    acc.totalTokens += entry.totalTokens;
    acc.count += entry.count;
    result[providerId] = acc;
  }
  return result;
}
