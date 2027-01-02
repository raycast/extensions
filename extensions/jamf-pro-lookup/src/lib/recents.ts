/**
 * "Recently viewed" device history, persisted in Raycast LocalStorage so an
 * empty search box shows something useful. Namespaced per device type so
 * computers and mobile devices don't mix, and per tenant and API client.
 * Stores only lightweight display fields — the detail view always re-fetches
 * fresh data by id.
 */
import { useCallback } from "react";
import { useLocalStorage } from "@raycast/utils";
import { getCacheScope } from "./jamf";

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
  buildingId?: string;
  osVersion?: string; // mobile
  deviceType?: string; // mobile
}

const MAX_RECENTS = 12;
/**
 * Per tenant and API client, so switching either never shows devices the
 * current client can't read.
 */
const storageKey = (ns: string) => `recents.${ns}.${getCacheScope()}.v1`;

/** Newest first, de-duplicated by id, capped at MAX_RECENTS. */
export function withRecent(list: RecentDevice[], item: RecentDevice): RecentDevice[] {
  return [item, ...list.filter((r) => r.id !== item.id)].slice(0, MAX_RECENTS);
}

/**
 * Recently viewed devices for one namespace, tenant and client. `recents` is null while
 * loading; `remember` moves a device to the front.
 */
export function useRecents(ns: string) {
  const { value, setValue, isLoading } = useLocalStorage<RecentDevice[]>(storageKey(ns), []);
  const remember = useCallback(
    (item: RecentDevice) => {
      if (!item.id) return;
      void setValue(withRecent(value ?? [], item));
    },
    [value, setValue],
  );
  return { recents: isLoading ? null : (value ?? []), remember };
}
