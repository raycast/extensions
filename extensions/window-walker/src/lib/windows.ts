import { execFile, execFileSync } from "child_process";
import { createHash } from "crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync } from "fs";
import { join } from "path";
import { WindowInfo } from "./types";
import { environment } from "@raycast/api";

/**
 * All Win32 work goes through a small native helper. Only its source ships with the
 * extension (assets/ww-helper.cs); on first use it is compiled with the C# compiler that
 * comes with Windows (.NET Framework 4) into the extension's support folder. The built
 * helper starts in a few tens of milliseconds, where powershell.exe + Add-Type took
 * 0.7-1 s per call.
 */
const HELPER_SOURCE = join(environment.assetsPath, "ww-helper.cs");
const ICON_CACHE_DIR = join(environment.supportPath, "icons");

try {
  if (!existsSync(ICON_CACHE_DIR)) mkdirSync(ICON_CACHE_DIR, { recursive: true });
} catch {
  // Ignore
}

function findCsc(): string {
  const windir = process.env.WINDIR || "C:\\Windows";
  for (const fw of ["Framework64", "Framework"]) {
    const csc = join(windir, "Microsoft.NET", fw, "v4.0.30319", "csc.exe");
    if (existsSync(csc)) return csc;
  }
  throw new Error("C# compiler (csc.exe from .NET Framework 4) not found");
}

let helperPath: string | null = null;

/** Path of the built helper; compiles it once per source version (~1 s), then reuses it. */
function getHelper(): string {
  if (helperPath) return helperPath;
  const source = readFileSync(HELPER_SOURCE);
  const hash = createHash("sha256").update(source).digest("hex").slice(0, 12);
  const exe = join(environment.supportPath, `ww-helper-${hash}.exe`);
  if (!existsSync(exe)) {
    const tmp = `${exe}.tmp.exe`;
    execFileSync(
      findCsc(),
      ["/nologo", "/optimize+", "/target:exe", "/reference:System.Drawing.dll", `/out:${tmp}`, HELPER_SOURCE],
      { windowsHide: true, encoding: "utf-8" },
    );
    try {
      execFileSync("cmd.exe", ["/c", "move", "/y", tmp, exe], { windowsHide: true });
    } catch {
      // Another instance may have finished first; use whichever exists.
    }
    removeOldHelpers(exe);
  }
  helperPath = existsSync(exe) ? exe : `${exe}.tmp.exe`;
  return helperPath;
}

function removeOldHelpers(current: string): void {
  try {
    for (const f of readdirSync(environment.supportPath)) {
      const p = join(environment.supportPath, f);
      if (f.startsWith("ww-helper-") && f.endsWith(".exe") && p !== current) {
        try {
          unlinkSync(p);
        } catch {
          // In use; try again next time.
        }
      }
    }
  } catch {
    // Ignore
  }
}

function runHelperSync(args: string[]): string {
  const helper = getHelper(); // a compile failure throws, so the UI can show it
  try {
    return execFileSync(helper, args, {
      encoding: "utf-8",
      windowsHide: true,
      maxBuffer: 10 * 1024 * 1024,
    }).trim();
  } catch (error) {
    console.error("ww-helper error:", error);
    return "";
  }
}

function runHelper(args: string[]): Promise<string> {
  return new Promise((resolve) => {
    let helper: string;
    try {
      helper = getHelper();
    } catch (error) {
      console.error("ww-helper error:", error);
      resolve("");
      return;
    }
    execFile(helper, args, { encoding: "utf-8", windowsHide: true, maxBuffer: 10 * 1024 * 1024 }, (err, stdout) => {
      if (err) console.error("ww-helper error:", err);
      resolve((stdout || "").trim());
    });
  });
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
const pendingIcons = new Set<string>();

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

/** Extract missing icons in the background; they show up on the next refresh. */
function extractMissingIcons(windows: WindowInfo[]): void {
  for (const w of windows) {
    const key = w.processName.toLowerCase();
    if (!w.processPath || iconCache.has(key) || pendingIcons.has(key)) continue;
    pendingIcons.add(key);
    const iconPath = join(ICON_CACHE_DIR, `${key}.png`);
    runHelper(["icon", w.processPath, iconPath]).then((out) => {
      pendingIcons.delete(key);
      iconCache.set(key, out === "OK" && existsSync(iconPath) ? iconPath : null);
    });
  }
}

// ---- Window list ----

let cachedWindowList: WindowInfo[] = [];
let cacheTimestamp = 0;
let refreshInFlight = false;
const CACHE_MAX_AGE = 1000;

function parseWindowList(output: string): WindowInfo[] {
  const windows: WindowInfo[] = [];
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split("|");
    if (parts.length < 5) continue;
    const handle = parseInt(parts[0], 10);
    const title = parts[1];
    if (isNaN(handle) || !title) continue;
    const processName = parts[2];
    windows.push({
      handle,
      title,
      processName,
      processPath: parts[3],
      isTopMost: parts[4] === "1",
      iconPath: getCachedIcon(processName) || undefined,
    });
  }
  return windows;
}

function storeWindowList(output: string): WindowInfo[] {
  if (!output) return cachedWindowList;
  cachedWindowList = parseWindowList(output);
  cacheTimestamp = Date.now();
  extractMissingIcons(cachedWindowList.filter((w) => !w.iconPath));
  return cachedWindowList;
}

/**
 * Visible windows. The first call fetches synchronously (~50 ms); later calls return the
 * cache at once and refresh it in the background without blocking.
 */
export function listWindows(): WindowInfo[] {
  if (cachedWindowList.length === 0) return refreshWindowListCache();
  if (Date.now() - cacheTimestamp > CACHE_MAX_AGE && !refreshInFlight) {
    refreshInFlight = true;
    runHelper(["list"])
      .then(storeWindowList)
      .finally(() => {
        refreshInFlight = false;
      });
  }
  return cachedWindowList;
}

/** Fetch the window list now. */
export function refreshWindowListCache(): WindowInfo[] {
  return storeWindowList(runHelperSync(["list"]));
}

// ---- Window actions ----

export function switchToWindow(handle: number): void {
  runHelperSync(["switch", String(handle)]);
}

export function minimizeWindow(handle: number): void {
  runHelperSync(["minimize", String(handle)]);
}

export function closeWindow(handle: number): void {
  runHelperSync(["close", String(handle)]);
}

export function moveWindow(handle: number, x: number, y: number, width: number, height: number): void {
  runHelperSync(["move", String(handle), String(x), String(y), String(width), String(height)]);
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
export function getAllScreens(): ScreenInfo[] {
  if (cachedScreens) return cachedScreens;
  const screens: ScreenInfo[] = [];
  runHelperSync(["screens"])
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .forEach((line, i) => {
      const p = line.split("|");
      if (p.length < 6) return;
      screens.push({
        name: `Monitor ${i + 1}`,
        isPrimary: p[1] === "1",
        x: parseInt(p[2], 10) || 0,
        y: parseInt(p[3], 10) || 0,
        width: parseInt(p[4], 10) || 1920,
        height: parseInt(p[5], 10) || 1080,
      });
    });
  cachedScreens = screens.length > 0 ? screens : [FALLBACK_SCREEN];
  return cachedScreens;
}

/**
 * Minimize all windows except the specified one.
 * Never minimizes Raycast windows to avoid killing the extension.
 */
export function minimizeAllExcept(handleToKeep: number): void {
  for (const w of listWindows()) {
    if (w.processName.toLowerCase() === "raycast") continue;
    if (w.handle !== handleToKeep) minimizeWindow(w.handle);
  }
}
