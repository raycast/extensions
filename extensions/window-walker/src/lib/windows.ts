import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "fs";
import { join } from "path";
import { environment } from "@raycast/api";
import {
  list_windows,
  switch_to_window,
  minimize_window,
  close_window,
  move_window,
  get_screens,
  extract_icon,
} from "rust:../../rust";
import { WindowInfo } from "./types";

/**
 * All Win32 work is done in Rust (rust/src/main.rs), built by `ray build`. This replaces
 * PowerShell scripts that started powershell.exe and compiled C# on every call (~0.7-1 s each).
 */

const ICON_CACHE_DIR = join(environment.supportPath, "icons");

try {
  if (!existsSync(ICON_CACHE_DIR)) mkdirSync(ICON_CACHE_DIR, { recursive: true });
} catch {
  // Ignore
}

/** Delete icons not used in 7 days. */
function cleanupOldIconCache(): void {
  try {
    const now = Date.now();
    const maxAge = 7 * 24 * 60 * 60 * 1000;
    for (const file of readdirSync(ICON_CACHE_DIR)) {
      if (!file.endsWith(".png")) continue;
      const filePath = join(ICON_CACHE_DIR, file);
      try {
        const stats = statSync(filePath);
        if (now - (stats.atimeMs || stats.mtimeMs) > maxAge) unlinkSync(filePath);
      } catch {
        // Ignore
      }
    }
  } catch {
    // Ignore
  }
}
cleanupOldIconCache();

// ---- Icons ----

const iconCache = new Map<string, string | null>();
const iconQueue: WindowInfo[] = [];
const queuedIcons = new Set<string>();
let iconWorkerRunning = false;

/** Only returns icons that already exist; never blocks. */
export function getCachedIcon(processName: string): string | null {
  const key = processName.toLowerCase();
  if (iconCache.has(key)) return iconCache.get(key) || null;
  const iconPath = join(ICON_CACHE_DIR, `${key}.png`);
  if (existsSync(iconPath)) {
    iconCache.set(key, iconPath);
    return iconPath;
  }
  return null;
}

/** Extract missing icons one at a time in the background; they show up on the next refresh. */
function extractMissingIcons(windows: WindowInfo[]): void {
  for (const w of windows) {
    const key = w.processName.toLowerCase();
    if (!key || !w.processPath || iconCache.has(key) || queuedIcons.has(key)) continue;
    queuedIcons.add(key);
    iconQueue.push(w);
  }
  if (!iconWorkerRunning) void runIconQueue();
}

async function runIconQueue(): Promise<void> {
  iconWorkerRunning = true;
  try {
    let w: WindowInfo | undefined;
    while ((w = iconQueue.shift())) {
      const key = w.processName.toLowerCase();
      const iconPath = join(ICON_CACHE_DIR, `${key}.png`);
      try {
        const ok = await extract_icon(w.processPath, iconPath);
        iconCache.set(key, ok && existsSync(iconPath) ? iconPath : null);
      } catch (error) {
        console.error("Icon extraction failed:", error);
        iconCache.set(key, null);
      }
      queuedIcons.delete(key);
    }
  } finally {
    iconWorkerRunning = false;
  }
}

// ---- Window list ----

let cachedWindowList: WindowInfo[] = [];
let cacheTimestamp = 0;
let refreshInFlight: Promise<WindowInfo[]> | null = null;
const CACHE_MAX_AGE = 1000;

/** Fetch the window list now and update the cache. */
export function refreshWindowListCache(): Promise<WindowInfo[]> {
  if (!refreshInFlight) {
    refreshInFlight = list_windows()
      .then((entries) => {
        cachedWindowList = entries.map((e) => ({
          handle: e.handle,
          title: e.title,
          processName: e.process_name,
          processPath: e.process_path,
          isTopMost: e.is_top_most,
          iconPath: getCachedIcon(e.process_name) || undefined,
        }));
        cacheTimestamp = Date.now();
        extractMissingIcons(cachedWindowList.filter((w) => !w.iconPath));
        return cachedWindowList;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

/**
 * Visible windows. The first call waits for the list; later calls return the cache at
 * once and refresh it in the background.
 */
export async function listWindows(): Promise<WindowInfo[]> {
  if (cachedWindowList.length === 0) return refreshWindowListCache();
  if (Date.now() - cacheTimestamp > CACHE_MAX_AGE) {
    refreshWindowListCache().catch((error) => console.error("Window list refresh failed:", error));
  }
  return cachedWindowList;
}

// ---- Window actions ----

export async function switchToWindow(handle: number): Promise<void> {
  await switch_to_window(handle);
}

export async function minimizeWindow(handle: number): Promise<void> {
  await minimize_window(handle);
}

export async function closeWindow(handle: number): Promise<void> {
  await close_window(handle);
}

export async function moveWindow(handle: number, x: number, y: number, width: number, height: number): Promise<void> {
  await move_window(handle, x, y, width, height);
}

// ---- Screens ----

export interface ScreenInfo {
  name: string;
  isPrimary: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

const FALLBACK_SCREEN: ScreenInfo = { name: "Primary", isPrimary: true, x: 0, y: 0, width: 1920, height: 1080 };
let cachedScreens: ScreenInfo[] | null = null;

/** Monitors rarely change while the list is open, so they are fetched once. */
export async function getAllScreens(): Promise<ScreenInfo[]> {
  if (cachedScreens) return cachedScreens;
  const screens = (await get_screens()).map((s, i) => ({
    name: `Monitor ${i + 1}`,
    isPrimary: s.is_primary,
    x: s.x,
    y: s.y,
    width: s.width,
    height: s.height,
  }));
  cachedScreens = screens.length > 0 ? screens : [FALLBACK_SCREEN];
  return cachedScreens;
}

/**
 * Minimize all windows except the specified one.
 * Never minimizes Raycast windows to avoid killing the extension.
 */
export async function minimizeAllExcept(handleToKeep: number): Promise<void> {
  const windows = await listWindows();
  await Promise.all(
    windows
      .filter((w) => w.processName.toLowerCase() !== "raycast" && w.handle !== handleToKeep)
      .map((w) => minimizeWindow(w.handle)),
  );
}
