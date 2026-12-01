import { environment } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { execFile } from "child_process";
import crypto from "crypto";
import fsSync from "fs";
import fs from "fs/promises";
import path from "path";
import { promisify } from "util";
import { Folder } from "../types";
import {
  getItemType,
  getSortedFolderItems,
  isItemMissing,
} from "./itemHelpers";

const execFileAsync = promisify(execFile);

// In-memory icon caches (0ms diskless lookups during the active session)
const inMemoryIconCache = new Map<string, string>();
const inMemoryFolderPreviewCache = new Map<string, string>();
const inMemoryFaviconCache = new Map<string, string>();
const pendingFaviconPromises = new Map<string, Promise<string | null>>();
const missingFaviconChecks = new Map<string, number>();
const NEGATIVE_CHECK_TTL_MS = 2000;
const missingCachedIconChecks = new Map<string, number>();
const missingPreviewChecks = new Map<string, number>();
const CUSTOM_ICON_CACHE_TTL_MS = 5000;
const resolvedCustomIconCache = new Map<
  string,
  { timestamp: number; source: string | null }
>();

async function pathExistsAsync(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

// Deduplication maps for in-flight async icon extraction and preview generation
const pendingIconPromises = new Map<string, Promise<string | null>>();
const pendingPreviewPromises = new Map<string, Promise<string | null>>();

// Bounded concurrency queue for app icon extraction
const MAX_CONCURRENT_TASKS = 4;
let activeTaskCount = 0;
const taskQueue: Array<() => void> = [];

function runWithConcurrencyLimit<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const execute = () => {
      activeTaskCount += 1;
      fn()
        .then(resolve, reject)
        .finally(() => {
          activeTaskCount -= 1;
          const next = taskQueue.shift();
          if (next) next();
        });
    };

    if (activeTaskCount < MAX_CONCURRENT_TASKS) {
      execute();
    } else {
      taskQueue.push(execute);
    }
  });
}

// Separate bounded concurrency queue for folder preview compositions
const MAX_CONCURRENT_PREVIEWS = 3;
let activePreviewCount = 0;
const previewTaskQueue: Array<() => void> = [];

function runWithPreviewConcurrencyLimit<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const execute = () => {
      activePreviewCount += 1;
      fn()
        .then(resolve, reject)
        .finally(() => {
          activePreviewCount -= 1;
          const next = previewTaskQueue.shift();
          if (next) next();
        });
    };

    if (activePreviewCount < MAX_CONCURRENT_PREVIEWS) {
      execute();
    } else {
      previewTaskQueue.push(execute);
    }
  });
}

// Built-in asset icons
const BUILTIN_ASSET_ICONS = new Set([
  "default_folder.png",
  "demo_folder.png",
  "glass_folder.png",
  "icon.png",
]);

const IMAGE_EXT_REGEX = /\.(ico|icns|png|jpg|jpeg|webp|svg|gif|tiff|heic)$/i;

/**
 * Checks if a folder or item icon value is a built-in asset or a local image file path.
 */
export function isCustomIconFile(iconValue?: string): boolean {
  if (!iconValue) return false;
  const trimmed = iconValue.trim();
  if (BUILTIN_ASSET_ICONS.has(trimmed)) return true;
  return trimmed.startsWith("/") && IMAGE_EXT_REGEX.test(trimmed);
}

let legacyCachesCleaned = false;
function cleanupLegacyIconCachesOnce(): void {
  if (legacyCachesCleaned) return;
  legacyCachesCleaned = true;
  for (const dirName of ["cached_app_icons", "folder_previews"]) {
    void fs
      .rm(path.join(environment.supportPath, dirName), {
        recursive: true,
        force: true,
      })
      .catch(() => {});
  }
}

/**
 * Computes the cached app icon PNG path in the support directory.
 */
function getCachedPngPath(appPath: string): string {
  const cacheDir = path.join(environment.supportPath, "cached_app_icons_v2");
  const pathHash = crypto.createHash("md5").update(appPath).digest("hex");
  return path.join(cacheDir, `${pathHash}.png`);
}

/**
 * Asynchronously discovers the .icns file inside an .app bundle without shell interpolation.
 */
async function findAppIcnsAsync(appPath: string): Promise<string | null> {
  if (!appPath.startsWith("/")) return null;
  const resourcesDir = path.join(appPath, "Contents", "Resources");
  if (!(await pathExistsAsync(resourcesDir))) return null;

  // Modern macOS apps with Assets.car store their true icon inside Assets.car;
  // let NSWorkspace.iconForFile render it instead of picking a stale/document .icns.
  if (await pathExistsAsync(path.join(resourcesDir, "Assets.car"))) {
    return null;
  }

  const plistPath = path.join(appPath, "Contents", "Info.plist");
  try {
    if (plistPath.startsWith("/") && (await pathExistsAsync(plistPath))) {
      const { stdout } = await execFileAsync("plutil", [
        "-extract",
        "CFBundleIconFile",
        "raw",
        plistPath,
      ]);
      const iconName = stdout.trim();
      if (iconName) {
        const fullIconName = iconName.endsWith(".icns")
          ? iconName
          : `${iconName}.icns`;
        const candidate = path.join(resourcesDir, fullIconName);
        if (await pathExistsAsync(candidate)) {
          return candidate;
        }
      }
    }
  } catch {
    // Fall back to NSWorkspace.iconForFile
  }

  return null;
}

/**
 * Returns a high-res (512x512) cached app icon synchronously if already cached on disk.
 * Never spawns child processes during render to keep UI responsive.
 */
export function getHighResAppIconSync(appPath: string): string | null {
  const mem = inMemoryIconCache.get(appPath);
  if (mem !== undefined) {
    return mem;
  }

  const negativeAt = missingCachedIconChecks.get(appPath);
  if (
    negativeAt !== undefined &&
    Date.now() - negativeAt < NEGATIVE_CHECK_TTL_MS
  ) {
    return null;
  }

  const cachedPngPath = getCachedPngPath(appPath);
  try {
    if (fsSync.existsSync(cachedPngPath)) {
      inMemoryIconCache.set(appPath, cachedPngPath);
      missingCachedIconChecks.delete(appPath);
      return cachedPngPath;
    }
  } catch {
    // Ignore read error
  }
  missingCachedIconChecks.set(appPath, Date.now());
  return null;
}

async function extractIconViaJXA(
  targetPath: string,
  outputPng: string,
): Promise<void> {
  const jxaScript = `
ObjC.import("AppKit");
function run(argv) {
  const targetApp = argv[0];
  const outputPng = argv[1];
  const size = 256;
  const ws = $.NSWorkspace.sharedWorkspace;
  const icon = ws.iconForFile(targetApp);
  const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
    null, size, size, 8, 4, true, false, $.NSCalibratedRGBColorSpace, 0, 0
  );
  $.NSGraphicsContext.saveGraphicsState;
  const ctx = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
  $.NSGraphicsContext.setCurrentContext(ctx);
  ctx.setImageInterpolation($.NSImageInterpolationHigh);
  icon.drawInRect($.NSMakeRect(0, 0, size, size));
  $.NSGraphicsContext.restoreGraphicsState;
  const png = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}));
  png.writeToFileAtomically(outputPng, true);
}
`;
  await runAppleScript(jxaScript, [targetPath, outputPng], {
    language: "JavaScript",
  });
}

/**
 * Re-extracts a cached Finder folder icon if the folder or its custom `Icon\r` file
 * was modified more recently than the cached PNG.
 */
export async function refreshStaleFolderIcon(
  folderPath: string,
): Promise<string | null> {
  if (!folderPath.startsWith("/")) return null;
  const cachedPngPath = getCachedPngPath(folderPath);
  const [pngStat, folderStat, iconFileStat] = await Promise.all([
    fs.stat(cachedPngPath).catch(() => null),
    fs.stat(folderPath).catch(() => null),
    fs.stat(path.join(folderPath, "Icon\r")).catch(() => null),
  ]);
  if (!folderStat) return null;

  const latestMtime = Math.max(folderStat.mtimeMs, iconFileStat?.mtimeMs ?? 0);
  if (pngStat && latestMtime <= pngStat.mtimeMs) {
    return null;
  }

  return runWithConcurrencyLimit(async () => {
    try {
      await fs.mkdir(path.dirname(cachedPngPath), { recursive: true });
      await extractIconViaJXA(folderPath, cachedPngPath);
      if (await pathExistsAsync(cachedPngPath)) {
        inMemoryIconCache.set(folderPath, cachedPngPath);
        missingCachedIconChecks.delete(folderPath);
        return cachedPngPath;
      }
    } catch {
      // Keep existing cached icon if refresh fails
    }
    return null;
  });
}

/**
 * Extracts and caches a 256x256 PNG icon from an .app bundle or Finder folder asynchronously.
 * Deduplicates concurrent requests for the same appPath and limits process concurrency.
 */
export async function getHighResAppIcon(
  appPath: string,
): Promise<string | null> {
  const syncCached = getHighResAppIconSync(appPath);
  if (syncCached) return syncCached;

  const existingPromise = pendingIconPromises.get(appPath);
  if (existingPromise) return existingPromise;

  const promise = runWithConcurrencyLimit(async () => {
    try {
      const recheck = getHighResAppIconSync(appPath);
      if (recheck) return recheck;

      if (!appPath.startsWith("/") || !(await pathExistsAsync(appPath))) {
        return null;
      }

      cleanupLegacyIconCachesOnce();
      const cacheDir = path.join(
        environment.supportPath,
        "cached_app_icons_v2",
      );
      await fs.mkdir(cacheDir, { recursive: true });
      const cachedPngPath = getCachedPngPath(appPath);

      // 1. Fast path: convert .icns directly via sips using argument array
      const icnsPath = await findAppIcnsAsync(appPath);
      if (icnsPath && icnsPath.startsWith("/")) {
        try {
          await execFileAsync("sips", [
            "-s",
            "format",
            "png",
            "-z",
            "256",
            "256",
            icnsPath,
            "--out",
            cachedPngPath,
          ]);
          if (await pathExistsAsync(cachedPngPath)) {
            inMemoryIconCache.set(appPath, cachedPngPath);
            missingCachedIconChecks.delete(appPath);
            return cachedPngPath;
          }
        } catch {
          // Fall through to NSWorkspace extraction
        }
      }

      // 2. Fallback for Assets.car bundles and Finder folders: draw 256x256 8-bit sRGB PNG via NSBitmapImageRep
      await extractIconViaJXA(appPath, cachedPngPath);

      if (await pathExistsAsync(cachedPngPath)) {
        inMemoryIconCache.set(appPath, cachedPngPath);
        missingCachedIconChecks.delete(appPath);
        return cachedPngPath;
      }
    } catch {
      // Return null on failure
    }
    return null;
  }).finally(() => {
    pendingIconPromises.delete(appPath);
  });

  pendingIconPromises.set(appPath, promise);
  return promise;
}

/**
 * Computes the deterministic converted PNG path for a custom folder icon file.
 */
function getCustomFolderIconCachePath(
  filePath: string,
  mtimeMs?: number,
): string {
  const cacheDir = path.join(environment.supportPath, "custom_folder_icons");
  const hashInput =
    mtimeMs !== undefined ? `${filePath}_${mtimeMs}_256` : `${filePath}_256`;
  const fileHash = crypto.createHash("md5").update(hashInput).digest("hex");
  return path.join(cacheDir, `folder_icon_${fileHash}.png`);
}

/**
 * Normalizes and caches a custom folder icon (.ico, .icns, .png, etc.) to 512x512 PNG.
 */
export async function prepareCustomFolderIcon(
  filePath: string,
): Promise<string> {
  if (!filePath || BUILTIN_ASSET_ICONS.has(filePath)) {
    return filePath || "";
  }
  if (!filePath.startsWith("/")) {
    return "";
  }

  resolvedCustomIconCache.delete(filePath);

  try {
    await fs.access(filePath);
    const cacheDir = path.join(environment.supportPath, "custom_folder_icons");
    await fs.mkdir(cacheDir, { recursive: true });

    const stat = await fs.stat(filePath);
    const destPngPath = getCustomFolderIconCachePath(filePath, stat.mtimeMs);

    if (await pathExistsAsync(destPngPath)) {
      return destPngPath;
    }

    await execFileAsync("sips", [
      "-s",
      "format",
      "png",
      "-Z",
      "256",
      filePath,
      "--out",
      destPngPath,
    ]);

    if (await pathExistsAsync(destPngPath)) {
      return destPngPath;
    }
  } catch {
    if (await pathExistsAsync(filePath)) {
      return filePath;
    }
  }

  return filePath;
}

/**
 * Computes the cache path for a folder's 2x2 live preview thumbnail.
 */
function getFolderPreviewPath(folder: Folder): string {
  const previewDir = path.join(environment.supportPath, "folder_previews_v2");
  const topFour = getSortedFolderItems(folder)
    .slice(0, 4)
    .map((a) => `${getItemType(a)}:${a.path}:${a.customIcon ?? ""}`)
    .join(",");
  const hash = crypto
    .createHash("md5")
    .update(`${folder.id}_${folder.sortBy ?? "manual"}_${topFour}_v4`)
    .digest("hex");
  return path.join(previewDir, `preview_box_${hash}.png`);
}

/**
 * Synchronously checks if the current 2x2 folder thumbnail is already cached on disk.
 * Keyed by the full previewPath so changes to the folder's apps immediately invalidate old previews.
 */
export function getFolderPreviewIconSync(folder: Folder): string | null {
  const previewPath = getFolderPreviewPath(folder);

  const cached = inMemoryFolderPreviewCache.get(previewPath);
  if (cached !== undefined) {
    return cached;
  }

  const negativeAt = missingPreviewChecks.get(previewPath);
  if (
    negativeAt !== undefined &&
    Date.now() - negativeAt < NEGATIVE_CHECK_TTL_MS
  ) {
    return null;
  }

  try {
    if (fsSync.existsSync(previewPath)) {
      inMemoryFolderPreviewCache.set(previewPath, previewPath);
      missingPreviewChecks.delete(previewPath);
      return previewPath;
    }
  } catch {
    // Ignore
  }
  missingPreviewChecks.set(previewPath, Date.now());
  return null;
}

/**
 * Generates an iOS/Launchpad-style 512x512 translucent squircle thumbnail containing up to 4 mini app icons.
 */
export async function generateFolderPreviewIcon(
  folder: Folder,
): Promise<string | null> {
  if (!folder.apps || folder.apps.length === 0) return null;

  const existing = getFolderPreviewIconSync(folder);
  if (existing) return existing;

  const previewPath = getFolderPreviewPath(folder);
  const pending = pendingPreviewPromises.get(previewPath);
  if (pending) return pending;

  // Resolve/extract high-res app icons first, outside the preview queue lock to prevent deadlock
  const task = async (): Promise<string | null> => {
    try {
      const recheck = getFolderPreviewIconSync(folder);
      if (recheck) return recheck;

      const resolvedIcons = await Promise.all(
        getSortedFolderItems(folder)
          .slice(0, 4)
          .map(async (item) => {
            if (item.customIcon && (await pathExistsAsync(item.customIcon))) {
              const prepared = await prepareCustomFolderIcon(item.customIcon);
              if (prepared && (await pathExistsAsync(prepared))) {
                return prepared;
              }
            }
            const itemType = getItemType(item);
            if (itemType === "url") {
              return "__URL_ITEM__";
            }
            if (itemType === "folder") {
              return (await pathExistsAsync(item.path)) ? item.path : null;
            }
            const iconP =
              getHighResAppIconSync(item.path) ??
              (await getHighResAppIcon(item.path));
            return iconP && (await pathExistsAsync(iconP)) ? iconP : null;
          }),
      );
      const appIconPaths = resolvedIcons.filter((p): p is string => p !== null);

      if (appIconPaths.length === 0) return null;

      // Acquire dedicated preview slot to compose the 2x2 preview icon
      return await runWithPreviewConcurrencyLimit(async () => {
        const recheckInside = getFolderPreviewIconSync(folder);
        if (recheckInside) return recheckInside;

        const previewDir = path.join(
          environment.supportPath,
          "folder_previews_v2",
        );
        await fs.mkdir(previewDir, { recursive: true });

        const bgAssetPath = path.join(
          environment.assetsPath,
          "glass_folder.png",
        );

        const jxaScript = `
ObjC.import("AppKit");
function run(argv) {
  const data = JSON.parse(argv[0]);
  const size = 256;
  const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
    null, size, size, 8, 4, true, false, $.NSCalibratedRGBColorSpace, 0, 0
  );
  $.NSGraphicsContext.saveGraphicsState;
  const ctx = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
  $.NSGraphicsContext.setCurrentContext(ctx);
  ctx.setImageInterpolation($.NSImageInterpolationHigh);

  if (data.glass_path && $.NSFileManager.defaultManager.fileExistsAtPath(data.glass_path)) {
    const bg = $.NSImage.alloc.initWithContentsOfFile(data.glass_path);
    if (bg) bg.drawInRect($.NSMakeRect(0, 0, size, size));
  }

  const n = data.icon_paths.length;
  let rects = [];
  if (n === 1) {
    rects = [$.NSMakeRect(63, 63, 130, 130)];
  } else if (n === 2) {
    rects = [$.NSMakeRect(36, 84, 88, 88), $.NSMakeRect(132, 84, 88, 88)];
  } else if (n === 3) {
    rects = [$.NSMakeRect(36, 132, 88, 88), $.NSMakeRect(132, 132, 88, 88), $.NSMakeRect(36, 36, 88, 88)];
  } else {
    rects = [$.NSMakeRect(36, 132, 88, 88), $.NSMakeRect(132, 132, 88, 88), $.NSMakeRect(36, 36, 88, 88), $.NSMakeRect(132, 36, 88, 88)];
  }

  const ws = $.NSWorkspace.sharedWorkspace;
  for (let i = 0; i < Math.min(n, rects.length); i++) {
    const p = data.icon_paths[i];
    let icon = null;
    if (p === "__URL_ITEM__") {
      icon = ws.iconForFile("/Applications/Safari.app");
      if (!icon) {
        icon = $.NSImage.imageWithSystemSymbolNameAccessibilityDescription("globe", $());
      }
    } else if (/\\.(png|jpg|jpeg|webp|gif|tiff|icns|ico)$/i.test(p) && $.NSFileManager.defaultManager.fileExistsAtPath(p)) {
      icon = $.NSImage.alloc.initWithContentsOfFile(p);
      if (!icon) {
        icon = ws.iconForFile(p);
      }
    } else if ($.NSFileManager.defaultManager.fileExistsAtPath(p)) {
      icon = ws.iconForFile(p);
    }
    if (icon) {
      const r = rects[i];
      const sz = icon.size;
      let drawRect = r;
      if (sz.width > 0 && sz.height > 0 && Math.abs(sz.width - sz.height) > 1) {
        const scale = Math.min(r.size.width / sz.width, r.size.height / sz.height);
        const w = sz.width * scale;
        const h = sz.height * scale;
        drawRect = $.NSMakeRect(
          r.origin.x + (r.size.width - w) / 2,
          r.origin.y + (r.size.height - h) / 2,
          w,
          h
        );
      }
      icon.drawInRect(drawRect);
    }
  }

  $.NSGraphicsContext.restoreGraphicsState;
  const png = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}));
  png.writeToFileAtomically(data.out_path, true);
}
`;

        const inputData = JSON.stringify({
          glass_path: bgAssetPath,
          out_path: previewPath,
          icon_paths: appIconPaths,
        });

        await runAppleScript(jxaScript, [inputData], {
          language: "JavaScript",
        });

        if (await pathExistsAsync(previewPath)) {
          inMemoryFolderPreviewCache.set(previewPath, previewPath);
          missingPreviewChecks.delete(previewPath);
          return previewPath;
        }
        return null;
      });
    } catch {
      // Fall back to glass_folder.png
      return null;
    }
  };

  const promise = task().finally(() => {
    pendingPreviewPromises.delete(previewPath);
  });

  pendingPreviewPromises.set(previewPath, promise);
  return promise;
}

/**
 * Shared bounded warm-up helper for folders and their contained apps.
 * Deduplicates app paths and runs through the bounded concurrency queue.
 */
export async function prewarmFoldersIcons(folders: Folder[]): Promise<boolean> {
  cleanupLegacyIconCachesOnce();
  let anyUpdated = false;

  // 1. Prioritize custom folder vector icons & visible 2x2 folder previews first
  const customVectorIcons = folders.filter(
    (folder) =>
      folder.icon &&
      folder.icon.startsWith("/") &&
      /\.(ico|icns)$/i.test(folder.icon) &&
      fsSync.existsSync(folder.icon),
  );

  if (customVectorIcons.length > 0) {
    const converted = await Promise.all(
      customVectorIcons.map(async (folder) => {
        const result = await prepareCustomFolderIcon(folder.icon!);
        return result !== folder.icon;
      }),
    );
    if (converted.some(Boolean)) {
      anyUpdated = true;
    }
  }

  const foldersNeedingPreview = folders.filter(
    (folder) =>
      folder.previewStyle !== "plain" &&
      !hasUsableCustomIcon(folder.icon) &&
      folder.apps &&
      folder.apps.length > 0 &&
      !getFolderPreviewIconSync(folder),
  );

  if (foldersNeedingPreview.length > 0) {
    const previews = await Promise.all(
      foldersNeedingPreview.map((folder) => generateFolderPreviewIcon(folder)),
    );
    if (previews.some(Boolean)) {
      anyUpdated = true;
    }
  }

  // 2. Defer remaining inner app icons & item-level vector icons so dashboard renders without waiting
  setTimeout(() => {
    const uniqueAppPaths = new Set<string>();
    for (const folder of folders) {
      for (const app of folder.apps) {
        const itemType = getItemType(app);
        if (
          (itemType === "app" || itemType === "folder") &&
          !isItemMissing(app) &&
          !getHighResAppIconSync(app.path)
        ) {
          uniqueAppPaths.add(app.path);
        }
      }
    }

    if (uniqueAppPaths.size > 0) {
      for (const appPath of uniqueAppPaths) {
        void getHighResAppIcon(appPath);
      }
    }

    for (const folder of folders) {
      for (const app of folder.apps) {
        if (
          app.customIcon &&
          app.customIcon.startsWith("/") &&
          /\.(ico|icns)$/i.test(app.customIcon) &&
          fsSync.existsSync(app.customIcon)
        ) {
          void prepareCustomFolderIcon(app.customIcon);
        }
      }
    }
  }, 120);

  return anyUpdated;
}

/**
 * Resolves a local custom icon path with a short-lived cache to avoid repeated stat/exists calls during render.
 */
function resolveCachedLocalCustomIcon(iconPath: string): string | null {
  const now = Date.now();
  const cached = resolvedCustomIconCache.get(iconPath);
  if (cached && now - cached.timestamp < CUSTOM_ICON_CACHE_TTL_MS) {
    return cached.source;
  }

  if (!fsSync.existsSync(iconPath)) {
    resolvedCustomIconCache.set(iconPath, { timestamp: now, source: null });
    return null;
  }

  let resolved = iconPath;
  if (/\.(ico|icns)$/i.test(iconPath)) {
    let convertedPath = getCustomFolderIconCachePath(iconPath);
    try {
      const stat = fsSync.statSync(iconPath);
      const mtimePath = getCustomFolderIconCachePath(iconPath, stat.mtimeMs);
      if (fsSync.existsSync(mtimePath)) {
        resolved = mtimePath;
        resolvedCustomIconCache.set(iconPath, {
          timestamp: now,
          source: resolved,
        });
        return resolved;
      }
      convertedPath = mtimePath;
    } catch {
      // Fallback to unversioned cache path if stat fails
    }

    if (fsSync.existsSync(convertedPath)) {
      resolved = convertedPath;
      resolvedCustomIconCache.set(iconPath, {
        timestamp: now,
        source: resolved,
      });
      return resolved;
    }

    try {
      fsSync.mkdirSync(path.dirname(convertedPath), { recursive: true });
    } catch {
      // Ignore directory creation failure
    }
    void execFileAsync("sips", [
      "-s",
      "format",
      "png",
      "-Z",
      "256",
      iconPath,
      "--out",
      convertedPath,
    ])
      .then(() => {
        resolvedCustomIconCache.delete(iconPath);
      })
      .catch(() => {});
  }

  resolvedCustomIconCache.set(iconPath, { timestamp: now, source: resolved });
  return resolved;
}

/**
 * Resolves an item's custom icon override path (if valid and available on disk).
 */
export function resolveItemCustomIconSource(
  customIcon?: string,
): string | null {
  if (!customIcon || !isCustomIconFile(customIcon)) {
    return null;
  }
  if (BUILTIN_ASSET_ICONS.has(customIcon)) {
    return customIcon;
  }
  if (customIcon.startsWith("/")) {
    return resolveCachedLocalCustomIcon(customIcon);
  }
  return null;
}

/**
 * Resolves a single icon string to a Raycast image source without blocking render.
 */
function resolveSingleIconSource(iconValue?: string): { source: string } {
  if (!iconValue || !isCustomIconFile(iconValue)) {
    return { source: "glass_folder.png" };
  }

  if (BUILTIN_ASSET_ICONS.has(iconValue)) {
    return { source: iconValue };
  }

  if (iconValue.startsWith("/")) {
    const resolved = resolveCachedLocalCustomIcon(iconValue);
    return { source: resolved ?? "glass_folder.png" };
  }

  return { source: "glass_folder.png" };
}

/**
 * Checks whether a stored custom icon value actually points to an existing built-in asset or local file.
 */
function hasUsableCustomIcon(iconValue?: string): boolean {
  if (!iconValue || !isCustomIconFile(iconValue)) return false;
  if (BUILTIN_ASSET_ICONS.has(iconValue)) return true;
  return (
    iconValue.startsWith("/") &&
    resolveCachedLocalCustomIcon(iconValue) !== null
  );
}

/**
 * Synchronously checks if a website favicon is already cached on disk.
 */
export function getCachedFaviconSync(url: string): string | null {
  let hostname = "";
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!hostname) return null;

  const mem = inMemoryFaviconCache.get(hostname);
  if (mem !== undefined) {
    return mem;
  }

  const negativeAt = missingFaviconChecks.get(hostname);
  if (
    negativeAt !== undefined &&
    Date.now() - negativeAt < NEGATIVE_CHECK_TTL_MS
  ) {
    return null;
  }

  const hash = crypto.createHash("md5").update(hostname).digest("hex");
  const cachePath = path.join(
    environment.supportPath,
    "cached_favicons",
    `${hash}.png`,
  );
  try {
    if (fsSync.existsSync(cachePath)) {
      inMemoryFaviconCache.set(hostname, cachePath);
      missingFaviconChecks.delete(hostname);
      return cachePath;
    }
  } catch {
    // Ignore read error
  }
  missingFaviconChecks.set(hostname, Date.now());
  return null;
}

/**
 * Downloads and caches a website favicon PNG in the background for instant future renders.
 */
export async function cacheFaviconAsync(url: string): Promise<string | null> {
  let hostname = "";
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!hostname) return null;

  const existingSync = getCachedFaviconSync(url);
  if (existingSync) return existingSync;

  const pending = pendingFaviconPromises.get(hostname);
  if (pending) return pending;

  const promise = (async (): Promise<string | null> => {
    try {
      const cacheDir = path.join(environment.supportPath, "cached_favicons");
      await fs.mkdir(cacheDir, { recursive: true });
      const hash = crypto.createHash("md5").update(hostname).digest("hex");
      const cachePath = path.join(cacheDir, `${hash}.png`);

      const sources = [
        `https://www.google.com/s2/favicons?sz=128&domain=${encodeURIComponent(hostname)}`,
        `https://api.ray.so/favicon?url=${encodeURIComponent(hostname)}&size=64`,
      ];

      for (const endpoint of sources) {
        try {
          const response = await fetch(endpoint, {
            signal: AbortSignal.timeout(4000),
          });
          if (!response.ok) continue;
          const contentType = response.headers.get("content-type") || "";
          if (!contentType.startsWith("image/")) continue;
          const buf = Buffer.from(await response.arrayBuffer());
          if (buf.length < 32) continue;
          await fs.writeFile(cachePath, buf);
          inMemoryFaviconCache.set(hostname, cachePath);
          missingFaviconChecks.delete(hostname);
          return cachePath;
        } catch {
          // Try next favicon provider
        }
      }
    } catch {
      // Ignore cache failure
    }
    return null;
  })().finally(() => {
    pendingFaviconPromises.delete(hostname);
  });

  pendingFaviconPromises.set(hostname, promise);
  return promise;
}

/**
 * Returns a safe image source for rendering a folder in Raycast.
 * 1. Custom image if specified and available
 * 2. Classic default_folder.png if previewStyle === "plain"
 * 3. 2x2 live preview if apps are present
 * 4. Fallback to translucent glass box
 */
export function getFolderIconSource(folderOrIcon?: Folder | string): {
  source: string;
} {
  if (!folderOrIcon) {
    return { source: "glass_folder.png" };
  }

  if (typeof folderOrIcon === "string") {
    return resolveSingleIconSource(folderOrIcon);
  }

  const folder = folderOrIcon;

  // 1. User specified a valid custom image file
  if (hasUsableCustomIcon(folder.icon)) {
    return resolveSingleIconSource(folder.icon);
  }

  // 2. Classic plain folder explicitly selected
  if (folder.previewStyle === "plain") {
    return { source: "default_folder.png" };
  }

  // 3. Empty folder without apps -> translucent glass squircle
  if (!folder.apps || folder.apps.length === 0) {
    return { source: "glass_folder.png" };
  }

  // 4. Folder with apps -> return cached 2x2 preview synchronously
  const syncPreview = getFolderPreviewIconSync(folder);
  if (syncPreview) {
    return { source: syncPreview };
  }

  // Generate in background on first frame while showing glass_folder.png
  void generateFolderPreviewIcon(folder);
  return { source: "glass_folder.png" };
}
