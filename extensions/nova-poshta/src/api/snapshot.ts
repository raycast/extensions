import { Cache, getPreferenceValues } from "@raycast/api";
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { fetchParcels, Parcel } from "./parcels";

// The last loaded parcels, shared between the list command and the widget
const cache = new Cache({ namespace: "parcels" });
const PARTIAL_MERGE_LIMIT = 24 * 60 * 60 * 1000;
// A widget run fails after 30 seconds, so give up earlier and keep the old data
const DEADLINE = 25_000;

export interface Snapshot {
  parcels: Parcel[];
  fetchedAt: number;
  // The last time every source answered
  completeAt?: number;
  // Sources that failed during the last load
  warning?: string;
}

// Cached parcels belong to one account, so caches are keyed by a digest of its API key
export function accountId(): string {
  const { apiKey } = getPreferenceValues<Preferences>();
  return createHash("sha256").update(apiKey.trim()).digest("hex").slice(0, 16);
}

export function readSnapshot(): Snapshot | undefined {
  const value = cache.get(accountId());
  return value ? (JSON.parse(value) as Snapshot) : undefined;
}

// When some sources fail, their parcels are kept from the previous snapshot for up to a day
export function saveSnapshot(fresh: Parcel[], warnings: string[]): Snapshot {
  const previous = readSnapshot();
  const now = Date.now();
  const isPartial = warnings.length > 0;
  let parcels = fresh;

  if (isPartial && previous?.completeAt && now - previous.completeAt < PARTIAL_MERGE_LIMIT) {
    const numbers = new Set(fresh.map((parcel) => parcel.number));
    parcels = [...fresh, ...previous.parcels.filter((parcel) => !numbers.has(parcel.number))];
  }

  const snapshot = {
    parcels,
    fetchedAt: now,
    completeAt: isPartial ? previous?.completeAt : now,
    warning: isPartial ? warnings.join("; ") : undefined,
  };
  cache.set(accountId(), JSON.stringify(snapshot));
  return snapshot;
}

export async function withDeadline<T>(task: Promise<T>, ms: number): Promise<T> {
  const timer = new AbortController();
  const deadline = sleep(ms, undefined, { signal: timer.signal }).then(() => {
    throw new Error("Nova Poshta did not answer in time");
  });
  try {
    return await Promise.race([task, deadline]);
  } finally {
    timer.abort();
  }
}

// Returns recent data from the cache; never throws, so old parcels stay visible on failure
export async function loadSnapshot(maxAge: number): Promise<{ snapshot?: Snapshot; error?: string }> {
  const cached = readSnapshot();
  if (cached && Date.now() - cached.fetchedAt < maxAge) return { snapshot: cached, error: cached.warning };

  try {
    const { parcels, warnings } = await withDeadline(fetchParcels(), DEADLINE);
    const snapshot = saveSnapshot(parcels, warnings);
    return { snapshot, error: snapshot.warning };
  } catch (error) {
    return { snapshot: cached, error: error instanceof Error ? error.message : String(error) };
  }
}
