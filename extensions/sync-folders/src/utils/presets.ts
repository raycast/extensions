import { randomUUID } from "crypto";
import type { SyncFolders, SyncFoldersFormValues } from "../types";

/** How `useLocalStorage` from @raycast/utils writes a Date in its JSON, and so how `last_sync` is stored. */
const STORED_DATE = "__raycast_cached_date__";

/** A `JSON.parse` reviver that reads those Dates back, as `useLocalStorage`'s own read does. */
export function reviveStoredDate(_key: string, value: unknown): unknown {
  return typeof value === "string" && value.startsWith(STORED_DATE) ? new Date(value.slice(STORED_DATE.length)) : value;
}

/** The presets from their LocalStorage value, `last_sync` as a Date; nothing stored yet is none. Broken JSON throws. */
export function parseSyncFolders(raw: string | undefined): SyncFolders[] {
  if (raw === undefined) return [];
  const parsed: unknown = JSON.parse(raw, reviveStoredDate);
  return Array.isArray(parsed) ? (parsed as SyncFolders[]) : [];
}

/** The preset fields the Create and Edit form sets. */
function formFields({ icon, name, source_folder, dest_folder, delete_dest, exclude_patterns }: SyncFoldersFormValues) {
  return { icon, name, source_folder: source_folder[0], dest_folder: dest_folder[0], delete_dest, exclude_patterns };
}

/** A new preset, from Create or Duplicate: an id of its own, never synced. */
export function createPreset(values: SyncFoldersFormValues): SyncFolders {
  return { id: randomUUID(), ...formFields(values) };
}

/** An edited preset keeps its id and its last sync, so Sync History and the widget still match it. */
export function editPreset(preset: SyncFolders, values: SyncFoldersFormValues): SyncFolders {
  return { ...preset, ...formFields(values) };
}

/** Everything that changes what rsync does with a preset: a sync confirmed in the widget is bound to it. */
export function syncConfig(preset: SyncFolders): string {
  const { source_folder = "", dest_folder = "", delete_dest = false, exclude_patterns = "" } = preset;
  return JSON.stringify([source_folder, dest_folder, delete_dest === true, exclude_patterns]);
}

/** A sync confirmed in the widget is honoured this long: time enough for My Sync Folders to open and load. */
export const SYNC_REQUEST_MS = 60 * 1000;

/**
 * What My Sync Folders does with the request the widget recorded for preset `id`: sync it, refuse
 * because the preset is gone or no longer what the user confirmed, or nothing when there is no
 * fresh request for it (a deeplink can carry the launch context, never the request).
 */
export function checkSyncRequest(
  request: unknown,
  id: string,
  preset: SyncFolders | undefined,
  now: number,
): "sync" | "changed" | "none" {
  if (typeof request !== "object" || request === null) return "none";
  const { id: requested, at, config } = request as { id?: unknown; at?: unknown; config?: unknown };
  if (requested !== id || typeof at !== "number" || now - at >= SYNC_REQUEST_MS) return "none";
  return preset && config === syncConfig(preset) ? "sync" : "changed";
}
