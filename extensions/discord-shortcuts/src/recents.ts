import { LocalStorage } from "@raycast/api";
import { DiscordTargetKind } from "./discord";
import { collectRecents, parseRecentStorageKey, Recent, recentPrefix, recentStorageKey } from "./recents-logic";

export type { Recent };

async function removeRecentKeys(keys: string[]): Promise<void> {
  // Wait for every deletion before the UI reloads, including on partial failure.
  const results = await Promise.allSettled(keys.map((key) => LocalStorage.removeItem(key)));
  const failure = results.find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
}

export async function readRecents(): Promise<Recent[]> {
  const items = await LocalStorage.allItems();
  return collectRecents(items as Record<string, unknown>).recents;
}

export async function recordRecent(kind: DiscordTargetKind, target: string): Promise<void> {
  // A concurrent command may still be pruning the previous launch of this chat.
  // Give each launch its own key so old snapshots can never delete a new visit.
  await LocalStorage.setItem(`${recentStorageKey(kind, target)}:${crypto.randomUUID()}`, Date.now());

  const { staleKeys } = collectRecents(await LocalStorage.allItems());
  await removeRecentKeys(staleKeys);
}

export async function removeRecent(kind: DiscordTargetKind, target: string): Promise<void> {
  const items = await LocalStorage.allItems();
  const keys = Object.keys(items).filter((key) => {
    const recent = parseRecentStorageKey(key);
    return recent?.kind === kind && recent.target === target;
  });
  await removeRecentKeys(keys);
}

export async function clearRecents(): Promise<void> {
  const items = await LocalStorage.allItems();
  await removeRecentKeys(Object.keys(items).filter((key) => key.startsWith(recentPrefix)));
}
