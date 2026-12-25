import { LocalStorage } from "@raycast/api";

const STORAGE_KEY = "project-usage-v1";

/** Number of openings kept per project; older ones only feed the counter. */
const MAX_VISITS = 32;

/** Upper bound of tracked projects, to keep the stored payload small. */
const MAX_RECORDS = 2000;

export interface UsageRecord {
  /** Total number of openings. */
  count: number;
  /** Timestamps (epoch ms) of the latest openings, oldest first. */
  visits: number[];
  /** Set when the project is manually pinned. */
  pinnedAt?: number;
}

export interface UsageStore {
  records: Record<string, UsageRecord>;
}

const EMPTY_STORE: UsageStore = { records: {} };

let cached: UsageStore | undefined;
let pendingWrite: Promise<void> = Promise.resolve();

export async function loadUsage(): Promise<UsageStore> {
  if (cached) {
    return cached;
  }

  try {
    const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
    cached = raw ? parseStore(raw) : EMPTY_STORE;
  } catch {
    cached = EMPTY_STORE;
  }

  return cached;
}

/**
 * Records that a project was opened, keeping the opening history for frecency.
 *
 * Best-effort: a lost count is harmless and must not fail an opening that
 * already happened, so a failed write is not reported.
 */
export async function recordProjectOpen(id: string, now = Date.now()): Promise<UsageStore> {
  return updateStore(
    (records) => {
      const existing = records[id] ?? { count: 0, visits: [] };
      records[id] = {
        ...existing,
        count: existing.count + 1,
        visits: [...existing.visits, now].slice(-MAX_VISITS),
      };
    },
    { bestEffort: true },
  );
}

/** Pins or unpins a project. Rejects when the change could not be saved. */
export async function setProjectPinned(id: string, pinned: boolean, now = Date.now()): Promise<UsageStore> {
  return updateStore((records) => {
    const existing = records[id];
    if (!pinned) {
      if (existing) {
        const unpinned = { ...existing };
        delete unpinned.pinnedAt;
        records[id] = unpinned;
      }
      return;
    }

    records[id] = { count: existing?.count ?? 0, visits: existing?.visits ?? [], pinnedAt: now };
  });
}

async function updateStore(
  mutate: (records: Record<string, UsageRecord>) => void,
  { bestEffort = false }: { bestEffort?: boolean } = {},
): Promise<UsageStore> {
  const store = await loadUsage();
  const previous = store;
  const records = { ...store.records };
  mutate(records);

  const next = { records: prune(records) };
  cached = next;

  try {
    await persist(next);
  } catch (error) {
    // Nothing reached the disk, so the in-memory copy goes back to what is
    // actually stored: the caller reports the failure against the real state.
    if (cached === next) {
      cached = previous;
    }

    if (!bestEffort) {
      throw error;
    }
  }

  return cached;
}

/**
 * Queues a write behind the previous one, so two quick actions cannot land out
 * of order. The queue itself never rejects — one failed write must not block
 * every later one — while the returned promise does, which is what lets each
 * caller decide whether the failure is worth reporting.
 */
function persist(store: UsageStore): Promise<void> {
  const payload = JSON.stringify(store);
  const write = pendingWrite.then(() => LocalStorage.setItem(STORAGE_KEY, payload));
  pendingWrite = write.catch(() => undefined);

  return write;
}

function prune(records: Record<string, UsageRecord>): Record<string, UsageRecord> {
  const entries = Object.entries(records);
  if (entries.length <= MAX_RECORDS) {
    return records;
  }

  const kept = entries.sort(([, a], [, b]) => lastActivity(b) - lastActivity(a)).slice(0, MAX_RECORDS);

  return Object.fromEntries(kept);
}

function lastActivity(record: UsageRecord): number {
  return Math.max(record.visits[record.visits.length - 1] ?? 0, record.pinnedAt ?? 0);
}

function parseStore(raw: string): UsageStore {
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null) {
    return EMPTY_STORE;
  }

  const records = (parsed as { records?: unknown }).records;
  if (typeof records !== "object" || records === null) {
    return EMPTY_STORE;
  }

  const valid: Record<string, UsageRecord> = {};
  for (const [id, value] of Object.entries(records as Record<string, unknown>)) {
    if (typeof value !== "object" || value === null) {
      continue;
    }

    const candidate = value as Partial<UsageRecord>;
    valid[id] = {
      count: typeof candidate.count === "number" ? candidate.count : 0,
      visits: Array.isArray(candidate.visits) ? candidate.visits.filter((v): v is number => typeof v === "number") : [],
      pinnedAt: typeof candidate.pinnedAt === "number" ? candidate.pinnedAt : undefined,
    };
  }

  return { records: valid };
}
