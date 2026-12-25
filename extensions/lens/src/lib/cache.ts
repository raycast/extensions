import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { normalizeHttpUrl } from "./url";

export const LENS_DATA_DIR = join(
  homedir(),
  "Library",
  "Containers",
  "com.angelakismax.browser",
  "Data",
  "Library",
  "Application Support",
  "Lens",
);

const BOOKMARKS_ICLOUD_PATH = join(LENS_DATA_DIR, "bookmarks-icloud.json");
const CACHE_PATH = join(LENS_DATA_DIR, "cache.json");

// Swift JSONEncoder encodes Date values as seconds since 2001-01-01T00:00:00Z.
const APPLE_REFERENCE_DATE_MS = Date.UTC(2001, 0, 1);

export function fromAppleTimestamp(seconds?: number): Date | undefined {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) {
    return undefined;
  }
  return new Date(APPLE_REFERENCE_DATE_MS + seconds * 1000);
}

/**
 * Decodes either a plain JSON object map or Swift's flat alternating
 * [key, value, key, value, ...] dictionary encoding.
 */
function decodeSwiftDictionary<T>(raw: unknown): Record<string, T> {
  if (!raw) {
    return {};
  }
  if (Array.isArray(raw)) {
    const result: Record<string, T> = {};
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const key = raw[i];
      const value = raw[i + 1];
      if (typeof key === "string" && value !== null && typeof value === "object") {
        result[key] = value as T;
      }
    }
    return result;
  }
  if (typeof raw === "object") {
    return raw as Record<string, T>;
  }
  return {};
}

export interface LensSpace {
  id: string;
  name: string;
  position: string;
}

export interface LensBookmark {
  id: string;
  title: string;
  url: string;
  spaceId: string;
  spaceName: string;
  folderPath: string;
}

export interface LensBookmarksData {
  spaces: LensSpace[];
  bookmarks: LensBookmark[];
}

interface RawSpace {
  name?: string;
  position?: string;
}

interface RawBookmarkItem {
  title?: string;
  url?: string;
  isFolder?: boolean;
  space?: string;
  parent?: string;
}

interface RawBookmarksFile {
  library?: {
    items?: unknown;
    spaces?: unknown;
  };
}

export function parseLensBookmarks(content: string): LensBookmarksData {
  const parsed = JSON.parse(content) as RawBookmarksFile;

  const rawSpaces = decodeSwiftDictionary<RawSpace>(parsed.library?.spaces);
  const rawItems = decodeSwiftDictionary<RawBookmarkItem>(parsed.library?.items);

  const spaces: LensSpace[] = Object.entries(rawSpaces)
    .map(([id, space]) => ({
      id,
      name: space.name?.trim() || "Untitled Space",
      position: space.position?.trim() || "",
    }))
    // Lens stores order as fractional-index strings; compare by code unit so "G" sorts before "d".
    .sort((a, b) => {
      if (a.position !== b.position) {
        if (!a.position) return 1;
        if (!b.position) return -1;
        return a.position < b.position ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });

  const spaceNameById = new Map(spaces.map((s) => [s.id, s.name]));

  const folderPathCache = new Map<string, string>();
  const getFolderPath = (folderId: string | undefined, seen = new Set<string>()): string => {
    if (!folderId || seen.has(folderId)) {
      return "";
    }
    const cached = folderPathCache.get(folderId);
    if (cached !== undefined) {
      return cached;
    }
    const folder = rawItems[folderId];
    if (!folder || !folder.isFolder) {
      return "";
    }
    seen.add(folderId);
    const parentPath = getFolderPath(folder.parent, seen);
    const name = folder.title?.trim() || "";
    const fullPath = parentPath && name ? `${parentPath} / ${name}` : name || parentPath;
    folderPathCache.set(folderId, fullPath);
    return fullPath;
  };

  const bookmarks: LensBookmark[] = [];
  for (const [id, item] of Object.entries(rawItems)) {
    if (item.isFolder || !item.url?.trim()) {
      continue;
    }
    const url = item.url.trim();
    const spaceId = item.space ?? "";
    bookmarks.push({
      id,
      title: item.title?.trim() || "Untitled bookmark",
      url,
      spaceId,
      spaceName: spaceNameById.get(spaceId) ?? "Other",
      folderPath: getFolderPath(item.parent),
    });
  }

  bookmarks.sort((a, b) => a.title.localeCompare(b.title));

  return { spaces, bookmarks };
}

export async function loadLensBookmarks(): Promise<LensBookmarksData> {
  const content = await readFile(BOOKMARKS_ICLOUD_PATH, "utf8");
  return parseLensBookmarks(content);
}

export interface LensDeviceTab {
  id: string;
  deviceId: string;
  title: string;
  url: string;
  host: string;
  deviceName: string;
  deviceKind: string;
  lastActive?: Date;
}

export interface LensSentLink {
  id: string;
  title: string;
  url: string;
  fromDevice: string;
  sentAt?: Date;
}

interface RawTab {
  title?: string;
  url?: string;
  host?: string;
  lastActive?: number;
}

interface RawDevice {
  id?: string;
  model?: string;
  kind?: string;
  tabs?: RawTab[];
}

interface RawSentLink {
  id?: string;
  title?: string;
  url?: string;
  fromDevice?: string;
  sentAt?: number;
}

interface RawCacheFile {
  devices?: RawDevice[];
  sent?: RawSentLink[];
}

function safeHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return "";
  }
}

export function parseLensCache(content: string): { tabs: LensDeviceTab[]; sent: LensSentLink[] } {
  const parsed = JSON.parse(content) as RawCacheFile;

  const tabs: LensDeviceTab[] = [];
  for (const device of parsed.devices ?? []) {
    const deviceKind = device.kind?.trim() || "";
    if (deviceKind.toLowerCase() === "mac") {
      continue;
    }
    const deviceName = device.model?.trim() || deviceKind || "Device";
    const deviceId = device.id ?? deviceName;
    for (const [index, tab] of (device.tabs ?? []).entries()) {
      const url = tab.url?.trim();
      if (!url || !normalizeHttpUrl(url)) {
        continue;
      }
      tabs.push({
        id: `${deviceId}-${index}-${url}`,
        deviceId,
        title: tab.title?.trim() || "Untitled tab",
        url,
        host: tab.host?.trim() || safeHostname(url),
        deviceName,
        deviceKind,
        lastActive: fromAppleTimestamp(tab.lastActive),
      });
    }
  }

  tabs.sort((a, b) => (b.lastActive?.getTime() ?? 0) - (a.lastActive?.getTime() ?? 0));

  const fallbackCounts = new Map<string, number>();
  const sent: LensSentLink[] = (parsed.sent ?? [])
    .filter((item): item is RawSentLink & { url: string } => {
      const url = item.url?.trim();
      return Boolean(url) && normalizeHttpUrl(url as string) !== null;
    })
    .map((item) => {
      const url = item.url.trim();
      const fallbackId = `sent-${item.sentAt ?? ""}-${url}`;
      const occurrence = (fallbackCounts.get(fallbackId) ?? 0) + 1;
      fallbackCounts.set(fallbackId, occurrence);
      return {
        id: item.id?.trim() || (occurrence > 1 ? `${fallbackId}-${occurrence}` : fallbackId),
        title: item.title?.trim() || safeHostname(url) || "Untitled link",
        url,
        fromDevice: item.fromDevice?.trim() || "iPhone",
        sentAt: fromAppleTimestamp(item.sentAt),
      };
    })
    .sort((a, b) => (b.sentAt?.getTime() ?? 0) - (a.sentAt?.getTime() ?? 0));

  return { tabs, sent };
}

export async function loadLensCache(): Promise<{ tabs: LensDeviceTab[]; sent: LensSentLink[] }> {
  const content = await readFile(CACHE_PATH, "utf8");
  return parseLensCache(content);
}
