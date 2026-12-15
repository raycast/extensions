import { open } from "@raycast/api";
import * as fs from "node:fs/promises";
import { readCachedSnapshot, writeCachedSnapshot } from "./cache";
import { getMacVolumeAndOsSummary, scanMacCategories } from "./macos";
import { CATEGORY_META, CATEGORY_ORDER, StorageCategory, StorageSnapshot, VolumeSummary } from "./types";
import { getWindowsVolumeSummary, scanWindowsCategories } from "./windows";

function getPlatformTag(): "darwin" | "win32" | "other" {
  if (process.platform === "darwin") {
    return "darwin";
  }
  if (process.platform === "win32") {
    return "win32";
  }
  return "other";
}

function buildPlaceholderCategories(volume: VolumeSummary, osBytes: number): StorageCategory[] {
  const clampedOs = Math.min(Math.max(0, osBytes), volume.usedBytes);
  const systemDataBytes = Math.max(0, volume.usedBytes - clampedOs);
  const osLabel = process.platform === "win32" ? "Windows" : "macOS";

  return CATEGORY_ORDER.map((id) => {
    const meta = CATEGORY_META[id];
    if (id === "os") {
      return {
        id,
        label: osLabel,
        bytes: clampedOs,
        hexColor: meta.hexColor,
        raycastColor: meta.raycastColor,
        paths: process.platform === "darwin" ? ["/System"] : [],
      };
    }
    if (id === "systemData") {
      return {
        id,
        label: meta.label,
        bytes: systemDataBytes,
        hexColor: meta.hexColor,
        raycastColor: meta.raycastColor,
        paths: [],
      };
    }
    return {
      id,
      label: meta.label,
      bytes: 0,
      hexColor: meta.hexColor,
      raycastColor: meta.raycastColor,
      paths: [],
    };
  });
}

function mergeCachedCategoriesWithFreshVolume(
  cached: StorageSnapshot,
  freshVolume: VolumeSummary,
  freshOsBytes?: number,
): StorageCategory[] {
  const nonSystemSum = cached.categories
    .filter((c) => c.id !== "systemData" && c.id !== "os")
    .reduce((sum, c) => sum + c.bytes, 0);

  const cachedOs = cached.categories.find((c) => c.id === "os")?.bytes ?? 0;
  const osBytes = freshOsBytes !== undefined && freshOsBytes > 0 ? freshOsBytes : cachedOs;
  const availableForUser = Math.max(0, freshVolume.usedBytes - osBytes);

  if (nonSystemSum > availableForUser && nonSystemSum > 0) {
    const scale = availableForUser / nonSystemSum;
    return cached.categories.map((cat) => {
      if (cat.id === "os") {
        return { ...cat, bytes: Math.min(osBytes, freshVolume.usedBytes) };
      }
      if (cat.id === "systemData") {
        return { ...cat, bytes: 0 };
      }
      return { ...cat, bytes: Math.round(cat.bytes * scale) };
    });
  }

  const freshSystemData = Math.max(0, availableForUser - nonSystemSum);
  return cached.categories.map((cat) => {
    if (cat.id === "os") {
      return { ...cat, bytes: Math.min(osBytes, freshVolume.usedBytes) };
    }
    if (cat.id === "systemData") {
      return { ...cat, bytes: freshSystemData };
    }
    return cat;
  });
}

async function getFallbackPosixVolume(): Promise<VolumeSummary> {
  const statfs = await fs.statfs("/");
  const totalBytes = Number(statfs.blocks) * Number(statfs.bsize);
  const availableBytes = Number(statfs.bavail) * Number(statfs.bsize);
  const usedBytes = Math.max(0, totalBytes - availableBytes);
  return {
    id: "root",
    name: "System Drive",
    mountPoint: "/",
    filesystem: "POSIX",
    totalBytes,
    usedBytes,
    availableBytes,
    rawFreeBytes: availableBytes,
    purgeableBytes: 0,
  };
}

export async function getFastStorageSnapshot(): Promise<StorageSnapshot> {
  const platform = getPlatformTag();
  const cached = readCachedSnapshot();

  let volume: VolumeSummary;
  let osBytes = 0;

  if (platform === "darwin") {
    const res = await getMacVolumeAndOsSummary();
    volume = res.volume;
    osBytes = res.osBytes;
  } else if (platform === "win32") {
    volume = await getWindowsVolumeSummary();
  } else {
    volume = await getFallbackPosixVolume();
  }

  if (cached && cached.categoriesComplete) {
    return {
      platform,
      volume,
      categories: mergeCachedCategoriesWithFreshVolume(cached, volume, platform === "darwin" ? osBytes : undefined),
      scannedAt: cached.scannedAt,
      categoriesComplete: true,
    };
  }

  return {
    platform,
    volume,
    categories: buildPlaceholderCategories(volume, osBytes),
    scannedAt: cached?.scannedAt ?? 0,
    categoriesComplete: false,
  };
}

export async function scanFullStorageSnapshot(): Promise<StorageSnapshot> {
  const platform = getPlatformTag();
  let volume: VolumeSummary;
  let categories: StorageCategory[];

  if (platform === "darwin") {
    const res = await getMacVolumeAndOsSummary();
    volume = res.volume;
    categories = await scanMacCategories(volume, res.osBytes);
  } else if (platform === "win32") {
    volume = await getWindowsVolumeSummary();
    categories = await scanWindowsCategories(volume);
  } else {
    volume = await getFallbackPosixVolume();
    categories = buildPlaceholderCategories(volume, 0);
  }

  const snapshot: StorageSnapshot = {
    platform,
    volume,
    categories,
    scannedAt: Date.now(),
    categoriesComplete: true,
  };

  writeCachedSnapshot(snapshot);
  return snapshot;
}

export async function openSystemStorageSettings(): Promise<void> {
  if (process.platform === "darwin") {
    await open("x-apple.systempreferences:com.apple.settings.Storage");
    return;
  }
  if (process.platform === "win32") {
    await open("ms-settings:storagesense");
    return;
  }
  await open("/");
}
