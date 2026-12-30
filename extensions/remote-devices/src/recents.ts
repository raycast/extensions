import { LocalStorage } from "@raycast/api";
import { RemoteProtocol } from "./protocols";
import {
  collectRecents,
  RecentConnection,
  recentPrefix,
  recentStorageKey,
} from "./recents-logic";

export type { RecentConnection };

export async function readRecents(): Promise<RecentConnection[]> {
  const items = await LocalStorage.allItems();
  return collectRecents(items as Record<string, unknown>).recents;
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
  const payload = {
    label: entry.label,
    protocol: entry.protocol,
    target: entry.target,
    ...(entry.host ? { host: entry.host } : {}),
    ...(entry.port ? { port: entry.port } : {}),
    ...(entry.username ? { username: entry.username } : {}),
    ...(entry.rdpFile ? { rdpFile: entry.rdpFile } : {}),
    ...(entry.rustdeskId ? { rustdeskId: entry.rustdeskId } : {}),
    ...(entry.anydeskId ? { anydeskId: entry.anydeskId } : {}),
    ...(entry.customUrl ? { customUrl: entry.customUrl } : {}),
    openedAt: Date.now(),
  };

  await LocalStorage.setItem(key, JSON.stringify(payload));
  const { staleKeys } = collectRecents(await LocalStorage.allItems());
  await Promise.all(
    staleKeys.map((staleKey) => LocalStorage.removeItem(staleKey)),
  );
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
