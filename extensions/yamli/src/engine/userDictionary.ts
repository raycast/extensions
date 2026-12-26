/* What the user picked before, kept through a storage adapter. */
import { collapseDoubles, normalizeLatin } from "./normalize.ts";

/** Synchronous; adapters may cache async storage. */
export interface PickStore {
  load(): string | null;
  save(data: string): void;
}

/** latin key -> arabic -> [count, lastUsed]; the last recorded comes last. */
type Picks = Map<string, Map<string, [count: number, lastUsed: number]>>;

function keyOf(latin: string): string {
  const word = latin.trim();
  // A number is its own key: normalising would drop 0 and 1.
  return /^\d+$/.test(word) ? word : collapseDoubles(normalizeLatin(word));
}

function invalid(): TypeError {
  return new TypeError("Invalid user dictionary data");
}

function objectEntries(value: unknown): [string, unknown][] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw invalid();
  return Object.entries(value);
}

const isAmount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** Adds `from` to `into`, keeping the higher count and the later time, so a repeat changes nothing. */
function merge(into: Picks, key: string, arabic: string, count: number, lastUsed: number): void {
  let words = into.get(key);
  if (!words) into.set(key, (words = new Map()));
  const old = words.get(arabic);
  words.set(arabic, [Math.max(count, old?.[0] ?? 0), Math.max(lastUsed, old?.[1] ?? 0)]);
}

/** Whether `json` is data of a later format, which must not be written over. */
function isNewer(json: string): boolean {
  try {
    const data: unknown = JSON.parse(json);
    const version = (data as { version?: unknown } | null)?.version;
    return typeof version === "number" && version > 1;
  } catch {
    return false;
  }
}

/** Reads the whole of `json` or throws a TypeError. */
function parse(json: string): Picks {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw invalid();
  }
  const { version, picks } = Object.fromEntries(objectEntries(data));
  if (version !== 1) throw invalid();
  const parsed: Picks = new Map();
  for (const [latin, words] of objectEntries(picks)) {
    for (const [arabic, pick] of objectEntries(words)) {
      if (!Array.isArray(pick) || pick.length !== 2 || !pick.every(isAmount)) throw invalid();
      // A pick was made at least once; its time may be the clock's zero.
      if (pick[0] === 0) throw invalid();
      const key = keyOf(latin);
      if (key && arabic) merge(parsed, key, arabic, pick[0]!, pick[1]!);
    }
  }
  return parsed;
}

export class UserDictionary {
  private picks: Picks = new Map();
  private readonly store: PickStore | undefined;
  private readonly now: () => number;
  /** The store holds data of a later format: learning stays in memory. */
  private keep = false;

  /**
   * Loads what the store holds; unreadable or corrupt data loads as empty. Data of
   * a later format is left in the store until `clear`.
   */
  constructor(store?: PickStore, now: () => number = Date.now) {
    this.store = store;
    this.now = now;
    this.reload();
  }

  /** Goes back to what the store holds, for when a change could not be stored. */
  reload(): void {
    this.picks = new Map();
    this.keep = false;
    try {
      const data = this.store?.load();
      this.keep = !!data && isNewer(data);
      if (data && !this.keep) this.picks = parse(data);
    } catch {
      // Learning starts again; the engine must keep working.
    }
  }

  /** Counts one pick of `arabic` for the word `latin`. */
  record(latin: string, arabic: string): void {
    const key = keyOf(latin);
    if (!key || !arabic) return;
    let words = this.picks.get(key);
    if (!words) this.picks.set(key, (words = new Map()));
    const count = words.get(arabic)?.[0] ?? 0;
    words.delete(arabic);
    words.set(arabic, [count + 1, this.now()]);
    this.save();
  }

  /** The picks for a word, most used first, then most recent. */
  lookup(latin: string): Array<{ arabic: string; count: number; lastUsed: number }> {
    return [...(this.picks.get(keyOf(latin)) ?? [])]
      .map(([arabic, [count, lastUsed]]) => ({ arabic, count, lastUsed }))
      .reverse()
      .sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed);
  }

  /** Forgets one pick of a word, or all of them. */
  remove(latin: string, arabic?: string): void {
    const key = keyOf(latin);
    if (arabic === undefined) this.picks.delete(key);
    else this.picks.get(key)?.delete(arabic);
    if (this.picks.get(key)?.size === 0) this.picks.delete(key);
    this.save();
  }

  /** Forgets everything, in the store too, whatever it holds. */
  clear(): void {
    this.picks.clear();
    this.keep = false;
    this.save();
  }

  /** All picks as JSON, for backup or for the store. */
  export(): string {
    const picks = Object.fromEntries([...this.picks].map(([latin, words]) => [latin, Object.fromEntries(words)]));
    return JSON.stringify({ version: 1, picks });
  }

  /** Merges exported data. Throws a TypeError on invalid data and then changes nothing. */
  import(json: string): void {
    for (const [latin, words] of parse(json)) {
      for (const [arabic, [count, lastUsed]] of words) {
        merge(this.picks, latin, arabic, count, lastUsed);
      }
    }
    this.save();
  }

  private save(): void {
    if (this.keep) return;
    try {
      this.store?.save(this.export());
    } catch {
      // A full or blocked store loses learning, nothing else.
    }
  }
}
