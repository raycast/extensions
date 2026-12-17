import { Cache, LocalStorage } from "@raycast/api";
import { ScannedTvApp } from "../protocols/adb/adb-scanner";
import { TvAppDefinition } from "./app-catalog";

const STORAGE_DEVICES_KEY = "android_tv_paired_devices_v1";
const STORAGE_ACTIVE_ID_KEY = "android_tv_active_id_v1";
const STORAGE_CUSTOM_APPS_KEY = "android_tv_custom_apps_v1";
const STORAGE_SCANNED_APPS_PREFIX = "android_tv_scanned_apps_v1:";
const STORAGE_SONY_PSK_PREFIX = "android_tv_sony_psk_v1:";
const STORAGE_RECENT_TYPED_TEXTS_KEY = "android_tv_recent_typed_texts_v1";
const STORAGE_AUTO_KEYBOARD_OVERRIDE_KEY = "android_tv_auto_keyboard_override_v1";

const CACHE_ACTIVE_TV_KEY = "sync_active_tv_v1";
const CACHE_STATUS_PREFIX = "sync_tv_status_v1:";

const syncCache = new Cache({ namespace: "android-tv-remote" });

export interface UnifiedDeviceRecord {
  id: string;
  name: string;
  model?: string;
  btMac?: string;
  lanMac?: string;
  castUuid?: string;
  remoteServerCertSha256?: string;
  paired: boolean;
  endpoints: {
    ip: string;
    remotePort: number;
    pairingPort: number;
    castPort: number;
    adbPort?: number;
  };
  lastSeenAt: number;
}

/**
 * Non-sensitive display summary stored in unencrypted synchronous `Cache` for instant UI paint.
 * Secrets (such as Sony Pre-Shared Keys) NEVER enter `Cache`; they remain strictly in encrypted `LocalStorage`.
 */
export interface PublicActiveTvCacheEntry {
  id: string;
  name: string;
  model?: string;
  paired: boolean;
  endpoints: {
    ip: string;
    remotePort: number;
    pairingPort: number;
    castPort: number;
    adbPort?: number;
  };
}

export interface CachedTvStatusSnapshot {
  tvId: string;
  updatedAt: number;
  online: boolean;
  poweredOn: boolean;
  volumePercent?: number;
  volumeMuted?: boolean;
  appName?: string;
  mediaTitle?: string;
  mediaSubtitle?: string;
  playerState?: "IDLE" | "PLAYING" | "PAUSED" | "BUFFERING";
  currentTimeSeconds?: number;
  durationSeconds?: number;
}

function toPublicCacheEntry(record: UnifiedDeviceRecord): PublicActiveTvCacheEntry {
  return {
    id: record.id,
    name: record.name,
    model: record.model,
    paired: record.paired,
    endpoints: { ...record.endpoints },
  };
}

export async function getSonyPsk(tvId: string): Promise<string | undefined> {
  const val = await LocalStorage.getItem<string>(`${STORAGE_SONY_PSK_PREFIX}${tvId}`);
  return val?.trim() || undefined;
}

export async function setSonyPsk(tvId: string, psk: string | undefined): Promise<void> {
  const key = `${STORAGE_SONY_PSK_PREFIX}${tvId}`;
  if (psk?.trim()) {
    await LocalStorage.setItem(key, psk.trim());
  } else {
    await LocalStorage.removeItem(key);
  }
}

export async function listPairedTvs(): Promise<UnifiedDeviceRecord[]> {
  const raw = await LocalStorage.getItem<string>(STORAGE_DEVICES_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as UnifiedDeviceRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function getActiveTvId(): Promise<string | undefined> {
  return LocalStorage.getItem<string>(STORAGE_ACTIVE_ID_KEY);
}

export function getActiveTvSync(): PublicActiveTvCacheEntry | undefined {
  const raw = syncCache.get(CACHE_ACTIVE_TV_KEY);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as PublicActiveTvCacheEntry;
  } catch {
    return undefined;
  }
}

export async function resolveActiveTv(): Promise<UnifiedDeviceRecord | undefined> {
  const cached = getActiveTvSync();
  const all = await listPairedTvs();
  if (all.length === 0) {
    syncCache.remove(CACHE_ACTIVE_TV_KEY);
    return undefined;
  }

  const activeId = await getActiveTvId();
  const chosen =
    all.find((d) => d.id === activeId) ?? (cached ? all.find((d) => d.id === cached.id) : undefined) ?? all[0];
  syncCache.set(CACHE_ACTIVE_TV_KEY, JSON.stringify(toPublicCacheEntry(chosen)));
  return chosen;
}

/**
 * Resolves a TV by explicit `tvName` (throwing if `tvName` was given and doesn't match any paired TV!),
 * falling back to the active TV ONLY when `tvName` was omitted.
 */
export async function resolveRequestedTv(tvName?: string): Promise<UnifiedDeviceRecord> {
  const [all, active] = await Promise.all([listPairedTvs(), resolveActiveTv()]);
  if (all.length === 0) {
    throw new Error("No Android TV is paired yet. Run 'Pair & Manage Android TVs' first.");
  }

  const trimmed = tvName?.trim();
  if (trimmed) {
    const q = trimmed.toLowerCase();
    const exactOrPartial =
      all.find((t) => t.name.toLowerCase() === q || t.id.toLowerCase() === q) ??
      all.find((t) => t.name.toLowerCase().includes(q));
    if (!exactOrPartial) {
      throw new Error(`No paired Android TV matching "${trimmed}" was found.`);
    }
    return exactOrPartial;
  }

  if (!active) {
    throw new Error("No active Android TV selected.");
  }
  return active;
}

export async function upsertPairedTv(record: UnifiedDeviceRecord, makeActive = true): Promise<void> {
  const all = await listPairedTvs();
  const idx = all.findIndex(
    (d) =>
      d.id === record.id ||
      (record.btMac && d.btMac === record.btMac) ||
      (record.remoteServerCertSha256 && d.remoteServerCertSha256 === record.remoteServerCertSha256)
  );

  if (idx >= 0) {
    all[idx] = {
      ...all[idx],
      ...record,
      lanMac: record.lanMac ?? all[idx].lanMac,
      endpoints: { ...all[idx].endpoints, ...record.endpoints },
    };
  } else {
    all.push(record);
  }

  await LocalStorage.setItem(STORAGE_DEVICES_KEY, JSON.stringify(all));

  const currentActiveId = await getActiveTvId();
  const savedRecord = idx >= 0 ? all[idx] : record;
  if (makeActive || !currentActiveId || currentActiveId === savedRecord.id) {
    await LocalStorage.setItem(STORAGE_ACTIVE_ID_KEY, savedRecord.id);
    syncCache.set(CACHE_ACTIVE_TV_KEY, JSON.stringify(toPublicCacheEntry(savedRecord)));
  }
}

/**
 * Atomically patches specific fields (such as `lanMac` or `endpoints.ip`) against the latest stored record
 * so background lookups never overwrite concurrent user edits to `name` or ports.
 */
export async function patchPairedTv(
  tvId: string,
  updater: (latest: UnifiedDeviceRecord) => UnifiedDeviceRecord
): Promise<UnifiedDeviceRecord | undefined> {
  const all = await listPairedTvs();
  const idx = all.findIndex((d) => d.id === tvId);
  if (idx < 0) return undefined;

  const updated = updater(all[idx]);
  all[idx] = updated;
  await LocalStorage.setItem(STORAGE_DEVICES_KEY, JSON.stringify(all));

  const currentActiveId = await getActiveTvId();
  if (currentActiveId === updated.id) {
    syncCache.set(CACHE_ACTIVE_TV_KEY, JSON.stringify(toPublicCacheEntry(updated)));
  }
  return updated;
}

export async function setActiveTv(tvId: string): Promise<UnifiedDeviceRecord | undefined> {
  const all = await listPairedTvs();
  const target = all.find((d) => d.id === tvId);
  if (!target) return undefined;
  await LocalStorage.setItem(STORAGE_ACTIVE_ID_KEY, target.id);
  syncCache.set(CACHE_ACTIVE_TV_KEY, JSON.stringify(toPublicCacheEntry(target)));
  return target;
}

export async function removePairedTv(tvId: string): Promise<void> {
  const all = (await listPairedTvs()).filter((d) => d.id !== tvId);
  await LocalStorage.setItem(STORAGE_DEVICES_KEY, JSON.stringify(all));
  await LocalStorage.removeItem(`${STORAGE_SCANNED_APPS_PREFIX}${tvId}`);
  await LocalStorage.removeItem(`${STORAGE_SONY_PSK_PREFIX}${tvId}`);
  syncCache.remove(`${CACHE_STATUS_PREFIX}${tvId}`);

  const currentActiveId = await getActiveTvId();
  if (currentActiveId === tvId) {
    if (all.length > 0) {
      await LocalStorage.setItem(STORAGE_ACTIVE_ID_KEY, all[0].id);
      syncCache.set(CACHE_ACTIVE_TV_KEY, JSON.stringify(toPublicCacheEntry(all[0])));
    } else {
      await LocalStorage.removeItem(STORAGE_ACTIVE_ID_KEY);
      syncCache.remove(CACHE_ACTIVE_TV_KEY);
    }
  }
}

export function getCachedStatusSnapshot(tvId: string): CachedTvStatusSnapshot | undefined {
  const raw = syncCache.get(`${CACHE_STATUS_PREFIX}${tvId}`);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as CachedTvStatusSnapshot;
  } catch {
    return undefined;
  }
}

export function setCachedStatusSnapshot(snapshot: CachedTvStatusSnapshot): void {
  syncCache.set(`${CACHE_STATUS_PREFIX}${snapshot.tvId}`, JSON.stringify(snapshot));
}

export async function getScannedAppsForTv(tvId: string): Promise<ScannedTvApp[]> {
  const raw = await LocalStorage.getItem<string>(`${STORAGE_SCANNED_APPS_PREFIX}${tvId}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as ScannedTvApp[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveScannedAppsForTv(tvId: string, apps: ScannedTvApp[]): Promise<void> {
  await LocalStorage.setItem(`${STORAGE_SCANNED_APPS_PREFIX}${tvId}`, JSON.stringify(apps));
}

export async function listCustomApps(): Promise<TvAppDefinition[]> {
  const raw = await LocalStorage.getItem<string>(STORAGE_CUSTOM_APPS_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as TvAppDefinition[];
  } catch {
    return [];
  }
}

export async function saveCustomApp(app: TvAppDefinition): Promise<void> {
  const existing = (await listCustomApps()).filter((a) => a.id !== app.id);
  existing.push(app);
  await LocalStorage.setItem(STORAGE_CUSTOM_APPS_KEY, JSON.stringify(existing));
}

export async function removeCustomApp(appId: string): Promise<void> {
  const existing = (await listCustomApps()).filter((a) => a.id !== appId);
  await LocalStorage.setItem(STORAGE_CUSTOM_APPS_KEY, JSON.stringify(existing));
}

const MAX_RECENT_TYPED_TEXTS = 8;

export async function listRecentTypedTexts(): Promise<string[]> {
  const raw = await LocalStorage.getItem<string>(STORAGE_RECENT_TYPED_TEXTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .slice(0, MAX_RECENT_TYPED_TEXTS);
  } catch {
    return [];
  }
}

export async function recordRecentTypedText(text: string): Promise<string[]> {
  const normalized = text.trim();
  if (!normalized) return listRecentTypedTexts();
  const existing = await listRecentTypedTexts();
  const next = [normalized, ...existing.filter((item) => item !== normalized)].slice(0, MAX_RECENT_TYPED_TEXTS);
  await LocalStorage.setItem(STORAGE_RECENT_TYPED_TEXTS_KEY, JSON.stringify(next));
  return next;
}

export async function clearRecentTypedTexts(): Promise<void> {
  await LocalStorage.removeItem(STORAGE_RECENT_TYPED_TEXTS_KEY);
}

export async function getAutoKeyboardOverride(): Promise<boolean | undefined> {
  const raw = await LocalStorage.getItem<string>(STORAGE_AUTO_KEYBOARD_OVERRIDE_KEY);
  if (raw === "true") return true;
  if (raw === "false") return false;
  return undefined;
}

export async function setAutoKeyboardOverride(enabled: boolean): Promise<void> {
  await LocalStorage.setItem(STORAGE_AUTO_KEYBOARD_OVERRIDE_KEY, enabled ? "true" : "false");
}
