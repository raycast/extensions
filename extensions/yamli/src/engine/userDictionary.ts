/* What the user picked before, kept through a storage adapter. */
import { digitsOf, normalizeLatin } from "./normalize.ts";
import { singled } from "./overrides.ts";

/** Synchronous; adapters may cache async storage. */
export interface PickStore {
  load(): string | null;
  save(data: string): void;
}

/**
 * The stored text of a word kept as typed. It is no text of its own, so that API and api
 * count together, and a replacement by crm is told from a CRM that stays.
 */
export const AS_TYPED = "";

/** latin key -> arabic or AS_TYPED -> [count, lastUsed]; the last recorded comes last. */
type Pick = [count: number, lastUsed: number];
type Picks = Map<string, Map<string, Pick>>;

/** Whether the digits of a word are a number. */
type IsAmount = (word: string) => boolean;

function keyOf(latin: string, isAmount: IsAmount): string {
  const word = latin.trim();
  // A number is its own key: normalising would drop 0 and 1.
  if (/^\d+$/.test(word)) return word;
  if (!isAmount(word)) return singled(normalizeLatin(word));
  // 77MAD is a number but 77mad a word, so it keeps its capitals to be read back.
  const lower = word.toLowerCase();
  return isAmount(lower) ? lower : word;
}

function invalid(): TypeError {
  return new TypeError("Invalid user dictionary data");
}

function objectEntries(value: unknown): [string, unknown][] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw invalid();
  return Object.entries(value);
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** Adds `from` to `into`, keeping the higher count and the later time, so a repeat changes nothing. */
function merge(into: Picks, key: string, arabic: string, count: number, lastUsed: number): void {
  let words = into.get(key);
  if (!words) into.set(key, (words = new Map()));
  const old = words.get(arabic);
  words.set(arabic, [Math.max(count, old?.[0] ?? 0), Math.max(lastUsed, old?.[1] ?? 0)]);
}

/** Reads the whole of `json` or throws a TypeError. */
function parse(json: string, isAmount: IsAmount): Picks {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw invalid();
  }
  const { version, picks } = Object.fromEntries(objectEntries(data));
  if (version !== 1 && version !== 2) throw invalid();
  const parsed: Picks = new Map();
  for (const [latin, words] of objectEntries(picks)) {
    for (const [arabic, pick] of objectEntries(words)) {
      if (!Array.isArray(pick) || pick.length !== 2 || !pick.every(isCount)) throw invalid();
      // A pick was made at least once; its time may be the clock's zero.
      if (pick[0] === 0) throw invalid();
      const key = keyOf(latin, isAmount);
      // Version 1 stored a word kept as typed as its key, as written then, and had no empty text.
      if (!key || (version === 1 && !arabic)) continue;
      const text = version === 1 && arabic === latin ? AS_TYPED : arabic;
      merge(parsed, key, text, pick[0]!, pick[1]!);
    }
  }
  return parsed;
}

export class UserDictionary {
  private picks: Picks = new Map();
  private readonly store: PickStore | undefined;
  private readonly now: () => number;
  private readonly isAmount: IsAmount;
  /** What each pick recorded in this session was before, to go back to. */
  private readonly earlier = new WeakMap<Pick, Pick>();
  private locked = false;

  /**
   * Loads what the store holds. Data that cannot be read, being damaged or of a later
   * format, loads as empty and is left in the store until `clear`.
   */
  constructor(
    store?: PickStore,
    now: () => number = Date.now,
    // Without a lexicon, digits that may be a number are kept as one.
    isAmount: IsAmount = (word) => digitsOf(word) !== "letters",
  ) {
    this.store = store;
    this.now = now;
    this.isAmount = isAmount;
    this.reload();
  }

  /** The store holds data that cannot be read: learning stays in memory. */
  get unreadable(): boolean {
    return this.locked;
  }

  /** Goes back to what the store holds, for when a change could not be stored. */
  reload(): void {
    this.picks = new Map();
    this.locked = false;
    try {
      const data = this.store?.load();
      if (data) this.picks = parse(data, this.isAmount);
    } catch {
      // The engine must keep working, but what is stored may still be recovered.
      this.locked = true;
    }
  }

  /**
   * What is stored for a pick: AS_TYPED for a word picked as it was typed. But where
   * ios is to be replaced by iOS, a typed iOS counts for that.
   */
  private textOf(latin: string, arabic: string): string {
    if (this.picks.get(keyOf(latin, this.isAmount))?.has(arabic)) return arabic;
    return arabic === latin.trim() ? AS_TYPED : arabic;
  }

  /** Counts one pick of `arabic` for the word `latin`. */
  record(latin: string, arabic: string): void {
    const key = keyOf(latin, this.isAmount);
    if (!key || !arabic) return;
    const text = this.textOf(latin, arabic);
    let words = this.picks.get(key);
    if (!words) this.picks.set(key, (words = new Map()));
    const old = words.get(text);
    const pick: Pick = [(old?.[0] ?? 0) + 1, this.now()];
    if (old) this.earlier.set(pick, old);
    words.delete(text);
    words.set(text, pick);
    this.save();
  }

  /** Takes back one pick, and its time if it was made in this session; the last one is forgotten. */
  unrecord(latin: string, arabic: string): void {
    const text = this.textOf(latin, arabic);
    const words = this.picks.get(keyOf(latin, this.isAmount));
    const pick = words?.get(text);
    if (!words || !pick) return;
    if (pick[0] <= 1) return this.remove(latin, arabic);
    words.set(text, this.earlier.get(pick) ?? [pick[0] - 1, pick[1]]);
    this.save();
  }

  /** The picks for a word, most used first, then most recent. */
  lookup(latin: string): Array<{ arabic: string; count: number; lastUsed: number }> {
    const typed = latin.trim();
    const found = new Map<string, { arabic: string; count: number; lastUsed: number }>();
    for (const [text, [count, lastUsed]] of this.picks.get(keyOf(latin, this.isAmount)) ?? []) {
      const arabic = text === AS_TYPED ? typed : text;
      // Kept as typed and replaced by the same text are one pick here.
      const other = found.get(arabic);
      // Added again, so that it takes the place of the one recorded last.
      found.delete(arabic);
      found.set(arabic, {
        arabic,
        count: count + (other?.count ?? 0),
        lastUsed: Math.max(lastUsed, other?.lastUsed ?? 0),
      });
    }
    return [...found.values()].reverse().sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed);
  }

  /** Forgets one pick of a word, or all of them. */
  remove(latin: string, arabic?: string): void {
    const key = keyOf(latin, this.isAmount);
    if (arabic === undefined) this.picks.delete(key);
    else this.picks.get(key)?.delete(this.textOf(latin, arabic));
    if (this.picks.get(key)?.size === 0) this.picks.delete(key);
    this.save();
  }

  /** Forgets everything, in the store too, whatever it holds. */
  clear(): void {
    this.picks.clear();
    this.locked = false;
    this.save();
  }

  /** All picks as JSON, for backup or for the store. */
  export(): string {
    const picks = Object.fromEntries([...this.picks].map(([latin, words]) => [latin, Object.fromEntries(words)]));
    return JSON.stringify({ version: 2, picks });
  }

  /** Merges exported data. Throws a TypeError on invalid data and then changes nothing. */
  import(json: string): void {
    for (const [latin, words] of parse(json, this.isAmount)) {
      for (const [arabic, [count, lastUsed]] of words) {
        merge(this.picks, latin, arabic, count, lastUsed);
      }
    }
    this.save();
  }

  private save(): void {
    if (this.locked) return;
    try {
      this.store?.save(this.export());
    } catch {
      // A full or blocked store loses learning, nothing else.
    }
  }
}
