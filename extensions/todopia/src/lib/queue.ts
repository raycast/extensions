// The queue of captures not yet taken by todopia, and the lease a run holds while it sends them.
//
// Every capture has its own key, so a run that adds one never races a run that removes another (one array under one
// key would be read, changed and written back by both).

import type { Capture } from "./capture";

/** The part of Raycast's LocalStorage the queue uses (tests pass a Map). */
export interface KV {
  getItem(key: string): Promise<string | number | boolean | undefined>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  allItems(): Promise<Record<string, unknown>>;
}

const PREFIX = "capture:";
const LEASE = "lease";

/** How long a lease holds without being renewed: a run that died lets the next one send after this. */
export const LEASE_MS = 30_000;

export class Queue {
  constructor(private readonly kv: KV) {}

  /** put stores a capture (a new one, or its new sentAt). */
  async put(c: Capture): Promise<void> {
    await this.kv.setItem(PREFIX + c.id, JSON.stringify(c));
  }

  async remove(id: string): Promise<void> {
    await this.kv.removeItem(PREFIX + id);
  }

  /** list returns every queued capture, oldest first. A value that does not read as a capture is left alone. */
  async list(): Promise<Capture[]> {
    const all = await this.kv.allItems();
    const out: Capture[] = [];
    for (const [key, value] of Object.entries(all)) {
      if (!key.startsWith(PREFIX) || typeof value !== "string") continue;
      const c = parse(value);
      if (c && PREFIX + c.id === key) out.push(c);
    }
    return out.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  /**
   * acquire takes the lease for owner when no other run holds a live one, and reports whether it did. LocalStorage
   * has no compare-and-set: the lease is written and read back, so of two runs writing at once only the last one's
   * read sees itself.
   */
  async acquire(owner: string, now: number): Promise<boolean> {
    const held = readLease(await this.kv.getItem(LEASE));
    if (held && held.owner !== owner && held.until > now) return false;
    await this.kv.setItem(LEASE, JSON.stringify({ owner, until: now + LEASE_MS }));
    return readLease(await this.kv.getItem(LEASE))?.owner === owner;
  }

  /** renew extends owner's lease; false when another run took it meanwhile (this run then stops sending). */
  async renew(owner: string, now: number): Promise<boolean> {
    const held = readLease(await this.kv.getItem(LEASE));
    if (held && held.owner !== owner) return false;
    await this.kv.setItem(LEASE, JSON.stringify({ owner, until: now + LEASE_MS }));
    return true;
  }

  async release(owner: string): Promise<void> {
    if (readLease(await this.kv.getItem(LEASE))?.owner === owner) await this.kv.removeItem(LEASE);
  }
}

function parse(value: string): Capture | undefined {
  try {
    const c = JSON.parse(value) as Partial<Capture>;
    if (typeof c.id !== "string" || typeof c.title !== "string" || typeof c.createdAt !== "number") return undefined;
    return {
      id: c.id,
      title: c.title,
      createdAt: c.createdAt,
      ...(typeof c.notes === "string" ? { notes: c.notes } : {}),
      ...(typeof c.sentAt === "number" ? { sentAt: c.sentAt } : {}),
    };
  } catch {
    return undefined; // not ours to judge: it stays, unread
  }
}

function readLease(value: unknown): { owner: string; until: number } | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const l = JSON.parse(value) as { owner?: unknown; until?: unknown };
    return typeof l.owner === "string" && typeof l.until === "number" ? { owner: l.owner, until: l.until } : undefined;
  } catch {
    return undefined; // a broken lease holds nothing: the next run overwrites it
  }
}
