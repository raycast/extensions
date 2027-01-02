import { Icon } from "@raycast/api";
import fsSync from "fs";
import { AppItem, Folder, FolderItemType, FolderSortOrder } from "../types";
import { t } from "./i18n";
import { isAppFilePath, isWindowsShellAppTarget } from "./platform";

export const SORT_ORDER_OPTIONS: Array<{
  value: FolderSortOrder;
  title: string;
  icon: Icon;
}> = [
  { value: "manual", title: t.sortManual, icon: Icon.List },
  { value: "mostUsed", title: t.sortMostUsed, icon: Icon.Star },
  { value: "recent", title: t.sortRecent, icon: Icon.Clock },
  { value: "alphabetical", title: t.sortAlphabetical, icon: Icon.Text },
];

export function getSortOrderLabel(sortBy: FolderSortOrder): string {
  return (
    SORT_ORDER_OPTIONS.find((opt) => opt.value === sortBy)?.title ??
    t.sortManual
  );
}

export function buildFolderSearchKeywords(folder: Folder): string[] {
  const unique = new Set<string>([folder.name]);
  for (const app of folder.apps) {
    unique.add(app.name);
    if (app.keywords) {
      for (const kw of app.keywords) {
        unique.add(kw);
      }
    }
  }
  return Array.from(unique);
}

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
const GENERIC_SCHEME_HOSTS = new Set([
  "open",
  "file",
  "channel",
  "extensions",
  "script-commands",
]);

export function deriveUrlDisplayName(url: string): string {
  try {
    const parsed = new URL(url);
    const scheme = parsed.protocol.replace(":", "").toLowerCase();
    if (scheme === "http" || scheme === "https") {
      return parsed.hostname.replace(/^www\./i, "");
    }
    if (scheme === "obsidian") {
      const fileParam = parsed.searchParams.get("file");
      if (fileParam) {
        const tail = fileParam.split(/[\\/]/).pop() || fileParam;
        return tail.replace(/\.md$/i, "") || "Obsidian";
      }
      const vaultParam = parsed.searchParams.get("vault");
      if (vaultParam) return vaultParam;
      return "Obsidian";
    }
    if (scheme === "raycast") {
      const segments = parsed.pathname.split("/").filter(Boolean);
      const last = segments.pop();
      if (last) {
        try {
          return decodeURIComponent(last);
        } catch {
          return last;
        }
      }
      return "Raycast";
    }
    if (
      parsed.hostname &&
      !GENERIC_SCHEME_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
      return parsed.hostname;
    }
    if (scheme) {
      return scheme.charAt(0).toUpperCase() + scheme.slice(1);
    }
    return url;
  } catch {
    return url;
  }
}
