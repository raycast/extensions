import { AS_TYPED, type Engine, UserDictionary } from "../engine/index.ts";
import { isLearnable } from "./choices.ts";

export interface Entry {
  latin: string;
  arabic: string;
  count: number;
  lastUsed: number;
  /** Kept in Latin as it is typed; `arabic` is then the Latin key. */
  typed?: true;
}

type Picks = Record<string, Record<string, [count: number, lastUsed: number]>>;

/** All picks, the latest first. */
export function entries(engine: Engine): Entry[] {
  const { picks } = JSON.parse(engine.user.export()) as { picks: Picks };
  return Object.entries(picks)
    .flatMap(([latin, words]) =>
      Object.entries(words).map(([text, [count, lastUsed]]): Entry => {
        if (text !== AS_TYPED) return { latin, arabic: text, count, lastUsed };
        return { latin, arabic: latin, count, lastUsed, typed: true };
      }),
    )
    .sort((a, b) => b.lastUsed - a.lastUsed || a.latin.localeCompare(b.latin));
}

/** What the dictionary stores for an entry, which tells its row from another with that text. */
export const storedText = ({ arabic, typed }: Entry): string => (typed ? AS_TYPED : arabic);

function add(engine: Engine, entry: Entry): void {
  const { latin, count, lastUsed } = entry;
  const picks: Picks = { [latin]: { [storedText(entry)]: [count, lastUsed] } };
  engine.user.import(JSON.stringify({ version: 2, picks }));
}

/**
 * Writes an entry in place of `old`, keeping its count and time. A new one takes the sum of the counts
 * of its Latin word and the present time, so that it comes first in every spelling of the key, where
 * a word kept as typed adds its count to a replacement by that spelling. The engine drops some of what
 * `latinError` and `arabicError` refuse, so check with them first.
 */
export function saveEntry(engine: Engine, entry: { latin: string; arabic: string }, old?: Entry): void {
  if (old) engine.user.remove(old.latin, storedText(old));
  const latin = entry.latin.trim();
  const arabic = entry.arabic.trim();
  // Saved unchanged, a word kept as typed must not turn into a replacement.
  const unchanged = latin === old?.latin && arabic === old.arabic;
  add(engine, {
    latin,
    arabic,
    typed: unchanged ? old.typed : undefined,
    count:
      old?.count ??
      Math.max(
        1,
        engine.user.lookup(latin).reduce((sum, pick) => sum + pick.count, 0),
      ),
    lastUsed: old?.lastUsed ?? Date.now(),
  });
}

/** Throws unless `json` is an exported dictionary. */
export function checkImport(json: string): void {
  new UserDictionary().import(json);
}

export function latinError(latin: string): string | undefined {
  const word = latin.trim();
  // A Latin letter, accented or not, is what is sure to be left as a key.
  const usable = isLearnable(word) && /[a-z]/i.test(word.normalize("NFKD"));
  return usable ? undefined : "Enter one Latin word";
}

export function arabicError(arabic: string): string | undefined {
  return arabic.trim() ? undefined : "Enter the Arabic";
}
