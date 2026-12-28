export type Rng = () => number;

/**
 * Picks a random item, avoiding anything in `recent` (most recent first) and the `current` item.
 * When every item is recent, falls back to the one used longest ago, so a small pool still rotates.
 */
export function pickFresh<T extends { id: string }>(
  items: readonly T[],
  recent: readonly string[] = [],
  current?: string,
  rng: Rng = Math.random,
): T | undefined {
  if (items.length === 0) return undefined;
  if (items.length === 1) return items[0];

  const others = items.filter((item) => item.id !== current);
  if (!others.length) return items[0];
  const recentSet = new Set(recent);
  const fresh = others.filter((item) => !recentSet.has(item.id));
  if (fresh.length > 0) return fresh[Math.floor(rng() * fresh.length)];

  const age = (id: string) => {
    const index = recent.indexOf(id);
    return index === -1 ? Number.POSITIVE_INFINITY : index;
  };
  return others.reduce((oldest, item) => (age(item.id) > age(oldest.id) ? item : oldest));
}

/** Prepends `id` to a most-recent-first list, removing duplicates and capping the length. */
export function remember(recent: readonly string[], id: string, cap = 40): string[] {
  return [id, ...recent.filter((x) => x !== id)].slice(0, cap);
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/**
 * Stable index for a calendar day, so today's question stays the same all day and changes tomorrow.
 * It steps through the list by a stride that shares no factor with its length, so every item comes up once
 * before any repeats, and two days in a row never land on neighbors in the list.
 */
export function dailyIndex(length: number, date: Date = new Date()): number {
  if (length <= 1) return 0;
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  const stride = [7, 11, 13, 17, 19, 23, 29, 31].find((n) => gcd(n, length) === 1 && n % length !== 1) ?? 1;
  return (((day * stride) % length) + length) % length;
}
