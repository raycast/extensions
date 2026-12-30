import { isDiscordTargetKind } from "./bindings-logic";
import { DiscordTargetKind, isValidTarget } from "./discord";

export const recentPrefix = "recent:";
export const recentLimit = 10;

export type Recent = {
  kind: DiscordTargetKind;
  target: string;
  openedAt: number;
};

export function recentStorageKey(kind: DiscordTargetKind, target: string): string {
  return `${recentPrefix}${kind}:${target}`;
}

export function parseRecentStorageKey(key: string): { kind: DiscordTargetKind; target: string } | undefined {
  if (!key.startsWith(recentPrefix)) return undefined;
  const rest = key.slice(recentPrefix.length);
  const separator = rest.indexOf(":");
  if (separator <= 0) return undefined;

  const kind = rest.slice(0, separator);
  const target = rest.slice(separator + 1);
  if (!isDiscordTargetKind(kind) || !isValidTarget(kind, target)) {
    return undefined;
  }

  return { kind, target };
}

export function sortRecents<T extends Recent>(recents: T[]): T[] {
  return [...recents].sort(
    (a, b) => b.openedAt - a.openedAt || a.kind.localeCompare(b.kind) || a.target.localeCompare(b.target),
  );
}

export function collectRecents(
  items: Record<string, unknown>,
  limit = recentLimit,
): { recents: Recent[]; staleKeys: string[] } {
  const newest = new Map<string, Recent & { key: string }>();
  const staleKeys: string[] = [];

  for (const [key, openedAt] of Object.entries(items)) {
    if (typeof openedAt !== "number" || !Number.isFinite(openedAt)) continue;
    const recent = parseRecentStorageKey(key);
    if (!recent) continue;

    const id = recentStorageKey(recent.kind, recent.target);
    const previous = newest.get(id);
    if (previous && previous.openedAt >= openedAt) {
      staleKeys.push(key);
      continue;
    }
    if (previous) staleKeys.push(previous.key);
    newest.set(id, { ...recent, openedAt, key });
  }

  const recents: Recent[] = [];
  for (const { key, ...recent } of sortRecents([...newest.values()])) {
    if (recents.length < limit) recents.push(recent);
    else staleKeys.push(key);
  }

  return { recents, staleKeys };
}
