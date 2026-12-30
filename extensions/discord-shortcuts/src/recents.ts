import { LocalStorage } from "@raycast/api";
import { DiscordTargetKind } from "./discord";
import { collectRecents, Recent, recentPrefix, recentStorageKey } from "./recents-logic";

export type { Recent };

export async function readRecents(): Promise<Recent[]> {
  const items = await LocalStorage.allItems();
  return collectRecents(items as Record<string, unknown>).recents;
}

export async function recordRecent(kind: DiscordTargetKind, target: string): Promise<void> {
  await LocalStorage.setItem(recentStorageKey(kind, target), Date.now());

  const { staleKeys } = collectRecents(await LocalStorage.allItems());
  await Promise.all(staleKeys.map((key) => LocalStorage.removeItem(key)));
}

export async function removeRecent(kind: DiscordTargetKind, target: string): Promise<void> {
  await LocalStorage.removeItem(recentStorageKey(kind, target));
}

export async function clearRecents(): Promise<void> {
  const items = await LocalStorage.allItems();
  await Promise.all(
    Object.keys(items)
      .filter((key) => key.startsWith(recentPrefix))
      .map((key) => LocalStorage.removeItem(key)),
  );
}
