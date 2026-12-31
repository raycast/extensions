import { LocalStorage } from "@raycast/api";
import { RemoteProtocol } from "./protocols";
import {
  collectRecents,
  RecentConnection,
  recentFieldsForProtocol,
  recentNeedsRewrite,
  recentPrefix,
  recentStorageKey,
  serializeRecentValue,
} from "./recents-logic";

export type { RecentConnection };

export async function readRecents(): Promise<RecentConnection[]> {
  const items = (await LocalStorage.allItems()) as Record<string, unknown>;
  const { recents, staleKeys } = collectRecents(items);
  await Promise.all(staleKeys.map((staleKey) => LocalStorage.removeItem(staleKey)));
  await Promise.all(
    recents
      .filter((recent) => recentNeedsRewrite(items[recent.key], recent))
      .map((recent) => LocalStorage.setItem(recent.key, serializeRecentValue(recent))),
  );
  return recents;
}

export async function recordRecent(entry: {
  label: string;
  protocol: RemoteProtocol;
  target: string;
  host?: string;
  port?: number;
  username?: string;
  rdpFile?: string;
  rustdeskId?: string;
  anydeskId?: string;
  customUrl?: string;
}): Promise<void> {
  const key = recentStorageKey(entry.protocol, entry.target);
  const used = recentFieldsForProtocol(entry.protocol, entry);
  const payload = {
    label: entry.label,
    protocol: entry.protocol,
    target: entry.target,
    ...used,
    openedAt: Date.now(),
  };

  await LocalStorage.setItem(key, JSON.stringify(payload));
  const { staleKeys } = collectRecents(await LocalStorage.allItems());
  await Promise.all(staleKeys.map((staleKey) => LocalStorage.removeItem(staleKey)));
}

export async function removeRecent(key: string): Promise<void> {
  await LocalStorage.removeItem(key);
}

export async function clearRecents(): Promise<void> {
  const items = await LocalStorage.allItems();
  await Promise.all(
    Object.keys(items)
      .filter((key) => key.startsWith(recentPrefix))
      .map((key) => LocalStorage.removeItem(key)),
  );
}
