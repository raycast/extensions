import { Cache, LocalStorage } from "@raycast/api";
import { ScannedTvApp } from "../protocols/adb/adb-scanner";
import { TvAppDefinition } from "./app-catalog";

const STORAGE_DEVICES_KEY = "android_tv_paired_devices_v1";
const STORAGE_ACTIVE_ID_KEY = "android_tv_active_id_v1";
const STORAGE_CUSTOM_APPS_KEY = "android_tv_custom_apps_v1";
const STORAGE_SCANNED_APPS_PREFIX = "android_tv_scanned_apps_v1:";

const CACHE_ACTIVE_TV_KEY = "sync_active_tv_v1";
const CACHE_STATUS_PREFIX = "sync_tv_status_v1:";

const syncCache = new Cache({ namespace: "android-tv-remote" });

export interface UnifiedDeviceRecord {
  id: string;
  name: string;
  model?: string;
  btMac?: string; // Identity ONLY (_androidtvremote2._tcp TXT `bt=`)
  lanMac?: string; // Normalized NIC MAC for Wake-on-LAN
  castUuid?: string;
  remoteServerCertSha256?: string;
  loungeScreenId?: string;
  sonyPsk?: string;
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

/**
 * Synchronous (<1ms) hot-path read for `no-view` global hotkeys, Remote mount, and `MenuBarExtra`.
 */
export function getActiveTvSync(): UnifiedDeviceRecord | undefined {
  const raw = syncCache.get(CACHE_ACTIVE_TV_KEY);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as UnifiedDeviceRecord;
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
  syncCache.set(CACHE_ACTIVE_TV_KEY, JSON.stringify(chosen));
  return chosen;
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
      loungeScreenId: record.loungeScreenId ?? all[idx].loungeScreenId,
      sonyPsk: record.sonyPsk ?? all[idx].sonyPsk,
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
    syncCache.set(CACHE_ACTIVE_TV_KEY, JSON.stringify(savedRecord));
  }
}

export async function setActiveTv(tvId: string): Promise<UnifiedDeviceRecord | undefined> {
  const all = await listPairedTvs();
  const target = all.find((d) => d.id === tvId);
  if (!target) return undefined;
  await LocalStorage.setItem(STORAGE_ACTIVE_ID_KEY, target.id);
  syncCache.set(CACHE_ACTIVE_TV_KEY, JSON.stringify(target));
  return target;
}

export async function removePairedTv(tvId: string): Promise<void> {
  const all = (await listPairedTvs()).filter((d) => d.id !== tvId);
  await LocalStorage.setItem(STORAGE_DEVICES_KEY, JSON.stringify(all));
  await LocalStorage.removeItem(`${STORAGE_SCANNED_APPS_PREFIX}${tvId}`);
  syncCache.remove(`${CACHE_STATUS_PREFIX}${tvId}`);

  const currentActiveId = await getActiveTvId();
  if (currentActiveId === tvId) {
    if (all.length > 0) {
      await LocalStorage.setItem(STORAGE_ACTIVE_ID_KEY, all[0].id);
      syncCache.set(CACHE_ACTIVE_TV_KEY, JSON.stringify(all[0]));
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
