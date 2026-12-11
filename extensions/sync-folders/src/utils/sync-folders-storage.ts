import { LocalStorage } from "@raycast/api";
import { SyncFolders } from "../types";
import { parseSyncFolders } from "./presets";

export const SYNC_FOLDER_STORAGE_KEY = "my-sync-folders";

/** The presets as `useLocalStorage` reads them, `last_sync` as a Date. */
export async function getSyncFolders(): Promise<SyncFolders[]> {
  return parseSyncFolders(await LocalStorage.getItem<string>(SYNC_FOLDER_STORAGE_KEY));
}

const SYNC_REQUEST_KEY = "widget-sync-request";

/** Records that the user just confirmed this preset's sync in the widget, with the configuration they saw (`syncConfig`). */
export async function requestSync(id: string, config: string): Promise<void> {
  await LocalStorage.setItem(SYNC_REQUEST_KEY, JSON.stringify({ id, at: Date.now(), config }));
}

/** The request the widget recorded, used up by reading it; undefined when there is none. `checkSyncRequest` decides. */
export async function takeSyncRequest(): Promise<unknown> {
  const raw = await LocalStorage.getItem<string>(SYNC_REQUEST_KEY);
  if (raw === undefined) return undefined;
  await LocalStorage.removeItem(SYNC_REQUEST_KEY);
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}
