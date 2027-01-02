import { LocalStorage, getPreferenceValues } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { usingTestKey } from "./api";
import type { VerifyResult } from "./client";

const STORAGE_KEY = "verification-history";
const MAX_ENTRIES = 50;

export type HistoryEntry = { email: string; result: VerifyResult; verifiedAt: number };

/** Test keys (ev_test_) return made-up samples, which must never look like real verifications later on. */
function isSample(result: VerifyResult): boolean {
  return result.source === "test";
}

/** Stored data may come from an older build or be hand-edited: drop anything that does not look right. */
function normalize(raw: unknown): HistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): HistoryEntry[] => {
    if (typeof item !== "object" || item === null) return [];
    const e = item as Partial<HistoryEntry>;
    if (typeof e.email !== "string" || typeof e.result !== "object" || e.result === null) return [];
    if (typeof e.result.state !== "string" || isSample(e.result)) return [];
    return [{ email: e.email, result: e.result, verifiedAt: typeof e.verifiedAt === "number" ? e.verifiedAt : 0 }];
  });
}

async function readStored(): Promise<HistoryEntry[]> {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
  if (!raw) return [];
  try {
    return normalize(JSON.parse(raw));
  } catch {
    return [];
  }
}

/**
 * Each write is read-modify-write on one key; queueing them keeps two results that finish
 * at the same moment from overwriting each other.
 */
let queue: Promise<unknown> = Promise.resolve();
function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
}

function recording(): boolean {
  return getPreferenceValues<Preferences>().saveHistory !== false;
}

/**
 * Saves one result (newest first, one row per address). Does nothing when history is switched off or
 * the result is a test-key sample. Every view and AI tool saves through here.
 */
export function saveResult(result: VerifyResult): Promise<HistoryEntry[] | undefined> {
  if (!recording() || usingTestKey() || isSample(result)) return Promise.resolve(undefined);
  return serialize(async () => {
    const key = result.email.toLowerCase();
    const current = await readStored();
    const next = [
      { email: result.email, result, verifiedAt: Date.now() },
      ...current.filter((e) => e.email.toLowerCase() !== key),
    ].slice(0, MAX_ENTRIES);
    await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  });
}

export function useHistory() {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [isLoading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setEntries(recording() ? await readStored() : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const add = useCallback(async (result: VerifyResult) => {
    const next = await saveResult(result);
    if (next) setEntries(next);
  }, []);

  const remove = useCallback(
    (email: string) =>
      serialize(async () => {
        const next = (await readStored()).filter((e) => e.email.toLowerCase() !== email.toLowerCase());
        await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        setEntries(next);
      }),
    [],
  );

  const clear = useCallback(
    () =>
      serialize(async () => {
        await LocalStorage.removeItem(STORAGE_KEY);
        setEntries([]);
      }),
    [],
  );

  return { entries, isLoading, add, remove, clear, recording: recording() };
}

export function formatWhen(ts: number): string {
  if (!ts) return "";
  return new Date(ts).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
