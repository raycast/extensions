/**
 * "Recently viewed" device history, persisted in Raycast LocalStorage so an
 * empty search box shows something useful. Namespaced per device type so
 * computers and mobile devices don't mix, and per tenant. Stores only lightweight display
 * fields — the detail view always re-fetches fresh data by id.
 */
import { LocalStorage } from "@raycast/api";
import { getBaseUrl } from "./jamf";

export interface RecentDevice {
  id: string;
  title: string;
  model?: string;
  serialNumber?: string;
  udid?: string;
  username?: string;
  realName?: string;
  managed?: boolean;
  lastCheckIn?: string;
  siteName?: string;
  osVersion?: string; // mobile
  deviceType?: string; // mobile
}

const MAX_RECENTS = 12;
/** Per tenant, so switching tenants never opens another tenant's device ids. */
const storageKey = (ns: string) => `recents.${ns}.${getBaseUrl()}.v2`;

export async function getRecents(ns: string): Promise<RecentDevice[]> {
  const raw = await LocalStorage.getItem<string>(storageKey(ns));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RecentDevice[]) : [];
  } catch {
    return [];
  }
}

export async function pushRecent(ns: string, item: RecentDevice): Promise<void> {
  if (!item.id) return;
  const list = await getRecents(ns);
  const next = [item, ...list.filter((r) => r.id !== item.id)].slice(0, MAX_RECENTS);
  await LocalStorage.setItem(storageKey(ns), JSON.stringify(next));
}

/** Pure helper for optimistic in-memory updates (mirrors pushRecent ordering). */
export function withRecent(list: RecentDevice[], item: RecentDevice): RecentDevice[] {
  return [item, ...list.filter((r) => r.id !== item.id)].slice(0, MAX_RECENTS);
}
