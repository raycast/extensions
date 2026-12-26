import { type Engine, UserDictionary } from "../engine/index.ts";
import { isLearnable } from "./choices.ts";

export interface Entry {
  latin: string;
  arabic: string;
  count: number;
  lastUsed: number;
}

type Picks = Record<string, Record<string, [count: number, lastUsed: number]>>;

/** All picks, the latest first. */
export function entries(engine: Engine): Entry[] {
  const { picks } = JSON.parse(engine.user.export()) as { picks: Picks };
  return Object.entries(picks)
    .flatMap(([latin, words]) =>
      Object.entries(words).map(([arabic, [count, lastUsed]]) => {
        return { latin, arabic, count, lastUsed };
      }),
    )
    .sort((a, b) => b.lastUsed - a.lastUsed || a.latin.localeCompare(b.latin));
}

function add(engine: Engine, { latin, arabic, count, lastUsed }: Entry): void {
  const picks: Picks = { [latin]: { [arabic]: [count, lastUsed] } };
  engine.user.import(JSON.stringify({ version: 1, picks }));
}

/**
 * Writes an entry in place of `old`, keeping its count and time. A new one takes the highest count
 * of its Latin word and the present time, so that it comes first. The engine drops some of what
 * `latinError` and `arabicError` refuse, so check with them first.
 */
export function saveEntry(engine: Engine, entry: { latin: string; arabic: string }, old?: Entry): void {
  if (old) engine.user.remove(old.latin, old.arabic);
  const latin = entry.latin.trim();
  add(engine, {
    latin,
    arabic: entry.arabic.trim(),
    count: old?.count ?? Math.max(1, engine.user.lookup(latin)[0]?.count ?? 0),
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

/** Takes back one pick: its count goes down by one, and at zero it is forgotten. */
export function unlearn(engine: Engine, latin: string, arabic: string): void {
  const pick = engine.user.lookup(latin).find((other) => other.arabic === arabic);
  if (!pick) return;
  engine.user.remove(latin, arabic);
  if (pick.count > 1) add(engine, { ...pick, latin, count: pick.count - 1 });
}
