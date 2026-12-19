import { Cache } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState, useSyncExternalStore } from "react";
import { listStreams } from "./workstream.ts";
import type { Settings, StreamSummary } from "./workstream.ts";

const cache = new Cache({ namespace: "workstream-status-v1" });
const maxAge = 60_000;
type Snapshot = {
  startedAt: number;
  checkedAt: number;
  streams: StreamSummary[];
};
const pending = new Map<string, Promise<Snapshot>>();

export function settingsKey(settings: Settings) {
  return JSON.stringify([
    settings.binaryPath?.trim() || process.env.WORKSTREAM_BIN || "",
    settings.configPath?.trim() || process.env.WORKSTREAM_CONFIG || "",
    process.env.XDG_CONFIG_HOME ?? "",
    process.env.WORKSTREAM_HOME ?? "",
  ]);
}

function parseSnapshot(value: string | undefined): Snapshot | undefined {
  if (!value) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

export async function refreshSnapshot(
  settings: Settings,
  force = false,
): Promise<Snapshot> {
  const key = settingsKey(settings);
  const previous = pending.get(key);
  if (previous) {
    if (!force) return previous;
    await previous.catch(() => undefined);
  }
  const current = parseSnapshot(cache.get(key));
  if (!force && current && Date.now() - current.checkedAt < maxAge)
    return current;

  const startedAt = Date.now();
  const task = listStreams(settings).then((streams) => {
    const next = { startedAt, checkedAt: Date.now(), streams };
    const latest = parseSnapshot(cache.get(key));
    if (latest && latest.startedAt > startedAt) return latest;
    cache.set(key, JSON.stringify(next));
    return next;
  });
  pending.set(key, task);
  try {
    return await task;
  } finally {
    if (pending.get(key) === task) pending.delete(key);
  }
}

export function useStreamSnapshot(
  settings: Settings,
  options?: { force?: boolean; onError?: (error: Error) => void },
) {
  const key = settingsKey(settings);
  const raw = useSyncExternalStore(cache.subscribe, () => cache.get(key));
  const [refreshCount, setRefreshCount] = useState(0);
  const { data, error, isLoading } = usePromise(
    async (settings: Settings, count: number, force: boolean) =>
      refreshSnapshot(settings, force || count > 0),
    [settings, refreshCount, options?.force ?? false],
    { onError: options?.onError },
  );
  const snapshot = parseSnapshot(raw) ?? data;
  return {
    snapshot,
    error,
    isLoading,
    refresh: () => setRefreshCount((count) => count + 1),
  };
}

export function checkedTime(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}
