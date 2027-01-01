import fsSync from "fs";
import { AppItem, Folder, FolderItemType } from "../types";
import { isAppFilePath, isWindowsShellAppTarget } from "./platform";

const canonicalPathCache = new Map<string, string>();
const inferredTypeCache = new Map<string, FolderItemType>();
const MISSING_CACHE_TTL_MS = 5000;
const missingCheckCache = new Map<
  string,
  { timestamp: number; missing: boolean }
>();

const DISALLOWED_URL_PROTOCOLS = new Set([
  "javascript:",
  "data:",
  "vbscript:",
  "blob:",
  "file:",
]);

/**
 * Invalidates cached missing-item status (all entries or a specific path).
 */
export function invalidateMissingCheckCache(targetPath?: string): void {
  if (targetPath) {
    missingCheckCache.delete(targetPath);
    inferredTypeCache.delete(targetPath);
  } else {
    missingCheckCache.clear();
    inferredTypeCache.clear();
  }
}

/**
 * Resolves a filesystem path to its canonical realpath, caching results during the active session.
 */
export function getCanonicalPath(targetPath: string): string {
  const cached = canonicalPathCache.get(targetPath);
  if (cached !== undefined) {
    return cached;
  }
  try {
    const resolved = fsSync.realpathSync(targetPath);
    canonicalPathCache.set(targetPath, resolved);
    return resolved;
  } catch {
    return targetPath;
  }
}

/**
 * Checks whether a string looks like a URL with an explicit scheme (e.g. https://, obsidian://).
 * Windows 드라이브 경로(C:\...)나 shell:AppsFolder\... 를 URL 스킴으로 오인하지 않도록 차단합니다.
 */
export function isUrlString(value: string): boolean {
  const trimmed = value.trim();
  if (/^[a-zA-Z]:[\\/]/.test(trimmed) || isWindowsShellAppTarget(trimmed)) {
    return false;
  }
  return /^[a-zA-Z][a-zA-Z0-9+.-]+:(?:\/\/|[^/\\\s])/.test(trimmed);
}

/**
 * Determines the effective item kind ("app", "url", "folder", or "file") with full backward compatibility.
 */
export function getItemType(item: AppItem): FolderItemType {
  if (
    item.type === "url" ||
    item.type === "folder" ||
    item.type === "file" ||
    item.type === "app"
  ) {
    return item.type;
  }
  if (isUrlString(item.path)) {
    return "url";
  }
  if (isAppFilePath(item.path) || Boolean(item.windowsAppId)) {
    return "app";
  }
  const cached = inferredTypeCache.get(item.path);
  if (cached !== undefined) {
    return cached;
  }
  let resolved: FolderItemType = "app";
  try {
    if (fsSync.existsSync(item.path)) {
      const stat = fsSync.statSync(item.path);
      if (stat.isDirectory()) {
        resolved = "folder";
      } else if (stat.isFile()) {
        resolved = "file";
      }
    }
  } catch {
    // Ignore stat errors and treat as app
  }
  inferredTypeCache.set(item.path, resolved);
  return resolved;
}

/**
 * Returns true when a local app or Finder/File Explorer folder no longer exists on disk.
 * Uses a short-lived cache to avoid redundant stat syscalls across re-renders.
 */
export function isItemMissing(item: AppItem): boolean {
  if (getItemType(item) === "url" || isWindowsShellAppTarget(item.path)) {
    return false;
  }
  const now = Date.now();
  const cached = missingCheckCache.get(item.path);
  if (cached && now - cached.timestamp < MISSING_CACHE_TTL_MS) {
    return cached.missing;
  }
  const missing = !fsSync.existsSync(item.path);
  missingCheckCache.set(item.path, { timestamp: now, missing });
  return missing;
}

/**
 * Counts how many items in a folder are missing from disk.
 */
export function countMissingItems(folder: Folder): number {
  return folder.apps.filter(isItemMissing).length;
}

/**
 * Returns folder items sorted according to the folder's `sortBy` setting without mutating `folder.apps`.
 */
export function getSortedFolderItems(folder: Folder): AppItem[] {
  const sortBy = folder.sortBy ?? "manual";
  switch (sortBy) {
    case "mostUsed":
      return [...folder.apps].sort(
        (a, b) =>
          (b.launchCount ?? 0) - (a.launchCount ?? 0) ||
          (b.lastLaunchedAt ?? 0) - (a.lastLaunchedAt ?? 0) ||
          a.name.localeCompare(b.name),
      );
    case "recent":
      return [...folder.apps].sort(
        (a, b) =>
          (b.lastLaunchedAt ?? 0) - (a.lastLaunchedAt ?? 0) ||
          (b.launchCount ?? 0) - (a.launchCount ?? 0) ||
          a.name.localeCompare(b.name),
      );
    case "alphabetical":
      return [...folder.apps].sort((a, b) => a.name.localeCompare(b.name));
    case "manual":
    default:
      return folder.apps;
  }
}

/**
 * Validates and normalizes user-entered URLs or custom-scheme deeplinks.
 * Prepends `https://` when a domain is entered without a scheme.
 */
export function normalizeUrlInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z]:[\\/]/.test(trimmed) || isWindowsShellAppTarget(trimmed)) {
    return null;
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]+:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (DISALLOWED_URL_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return null;
    }
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      if (
        !parsed.hostname ||
        (!parsed.hostname.includes(".") &&
          parsed.hostname !== "localhost" &&
          !parsed.hostname.startsWith("["))
      ) {
        return null;
      }
      return parsed.toString();
    }
    return candidate;
  } catch {
    return null;
  }
}

/**
 * Derives a clean default display name from a normalized URL or custom deeplink.
 */
export function deriveUrlDisplayName(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname) {
      return parsed.hostname.replace(/^www\./i, "");
    }
    return parsed.protocol.replace(":", "") || url;
  } catch {
    return url;
  }
}
