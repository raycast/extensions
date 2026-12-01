import {
  Cache,
  closeMainWindow,
  environment,
  getApplications,
  open as raycastOpen,
  showToast,
  Toast,
} from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";
import { execFile } from "child_process";
import fsSync from "fs";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { promisify } from "util";
import { AppItem } from "../types";
import { t } from "./i18n";
import { getItemType, normalizeUrlInput } from "./itemHelpers";
import { invalidateRunningAppsCache } from "./processControl";
import { recordItemsLaunched } from "./storage";

const execFileAsync = promisify(execFile);

// Standard directories where applications are installed on macOS
const SCAN_DIRECTORIES = [
  "/Applications",
  "/System/Applications",
  "/System/Applications/Utilities",
  "/System/Cryptexes/App/System/Applications",
  "/System/Library/CoreServices",
  path.join(os.homedir(), "Applications"),
];

const MAX_SCANNED_DIRECTORIES = 3000;

const SKIP_DIRECTORY_NAMES = new Set([
  "Contents",
  "node_modules",
  "Library",
  "_CodeSignature",
  "Frameworks",
  "PlugIns",
  "Resources",
  "SDKs",
  "Documentation",
  "Headers",
  "venv",
  "site-packages",
  "htdocs",
  "vendor",
  "Caches",
  "Logs",
]);

const SKIP_BUNDLE_EXTENSIONS = [
  ".app",
  ".framework",
  ".bundle",
  ".plugin",
  ".qlgenerator",
  ".prefPane",
  ".saver",
  ".kext",
  ".dSYM",
  ".xcodeproj",
  ".xcworkspace",
  ".photoslibrary",
  ".musiclibrary",
  ".tvlibrary",
];

function shouldSkipDirectory(name: string): boolean {
  if (name.startsWith(".") || SKIP_DIRECTORY_NAMES.has(name)) {
    return true;
  }
  const lower = name.toLowerCase();
  return SKIP_BUNDLE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * Builds search keyword variants from an app name and optional extra metadata terms.
 * e.g. "Microsoft PowerPoint" -> ["Microsoft", "PowerPoint", "MicrosoftPowerPoint"]
 */
function buildSearchKeywords(
  appName: string,
  extraTerms: Array<string | undefined> = [],
): string[] {
  const tokens: string[] = [];
  for (const rawTerm of [appName, ...extraTerms]) {
    if (!rawTerm) continue;
    const trimmed = rawTerm.trim();
    if (!trimmed) continue;

    const words = trimmed
      .split(/[\s\-_.]+/)
      .map((w) => w.trim())
      .filter(Boolean);
    const compact = trimmed.replace(/\s+/g, "");
    tokens.push(...words, compact);
  }
  return Array.from(new Set(tokens));
}

const APP_SCAN_CACHE_TTL_MS = 5 * 60_000;
const APP_SCAN_CACHE_NAMESPACE = "app_scan_mirror_v1";
const APP_SCAN_CACHE_KEY = "installed_apps_v2";
let appScanCacheInstance: Cache | null | undefined;
let cachedAppScan: { timestamp: number; items: AppItem[] } | null = null;
let pendingAppScanPromise: Promise<AppItem[]> | null = null;

function getAppScanCache(): Cache | null {
  if (appScanCacheInstance !== undefined) return appScanCacheInstance;
  try {
    fsSync.mkdirSync(environment.supportPath, { recursive: true });
    appScanCacheInstance = new Cache({ namespace: APP_SCAN_CACHE_NAMESPACE });
  } catch {
    appScanCacheInstance = null;
  }
  return appScanCacheInstance;
}

/**
 * Synchronously returns cached installed apps from memory or disk Cache if available.
 */
export function getCachedInstalledAppsSync(): {
  items: AppItem[];
  isFresh: boolean;
} | null {
  const now = Date.now();
  if (cachedAppScan) {
    return {
      items: cachedAppScan.items,
      isFresh: now - cachedAppScan.timestamp < APP_SCAN_CACHE_TTL_MS,
    };
  }
  try {
    const raw = getAppScanCache()?.get(APP_SCAN_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        timestamp?: number;
        items?: AppItem[];
      };
      if (
        parsed &&
        typeof parsed.timestamp === "number" &&
        Array.isArray(parsed.items)
      ) {
        cachedAppScan = { timestamp: parsed.timestamp, items: parsed.items };
        return {
          items: parsed.items,
          isFresh: now - parsed.timestamp < APP_SCAN_CACHE_TTL_MS,
        };
      }
    }
  } catch {
    // Fallback to async scan
  }
  return null;
}

/**
 * Scans all installed .app applications on the macOS system.
 * Combines Raycast's LaunchServices application index with unlimited-depth recursive directory scanning
 * and caches results in memory and disk Cache for 5 minutes to keep AddAppView instant.
 */
export async function scanInstalledApps(
  forceRefresh = false,
): Promise<AppItem[]> {
  if (!forceRefresh) {
    const cached = getCachedInstalledAppsSync();
    if (cached?.isFresh) {
      return cached.items;
    }
  }
  if (pendingAppScanPromise) {
    return pendingAppScanPromise;
  }

  pendingAppScanPromise = performScanInstalledApps()
    .then((items) => {
      const timestamp = Date.now();
      cachedAppScan = { timestamp, items };
      try {
        getAppScanCache()?.set(
          APP_SCAN_CACHE_KEY,
          JSON.stringify({ timestamp, items }),
        );
      } catch {
        // Ignore disk cache write failure
      }
      return items;
    })
    .finally(() => {
      pendingAppScanPromise = null;
    });

  return pendingAppScanPromise;
}

async function performScanInstalledApps(): Promise<AppItem[]> {
  const discoveredByCanonicalPath = new Map<string, AppItem>();
  const visitedRealDirs = new Set<string>();

  async function collectDirApps(
    dir: string,
    parentSubfolder?: string,
  ): Promise<AppItem[]> {
    const items: AppItem[] = [];
    try {
      if (visitedRealDirs.size >= MAX_SCANNED_DIRECTORIES) {
        return items;
      }
      const realDir = await fs.realpath(dir).catch(() => dir);
      if (visitedRealDirs.has(realDir)) {
        return items;
      }
      visitedRealDirs.add(realDir);

      const entries = await fs.readdir(dir, { withFileTypes: true });
      const nestedPromises: Promise<AppItem[]>[] = [];

      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue;
        const fullPath = path.join(dir, entry.name);

        let isDir = entry.isDirectory();
        if (!isDir && entry.isSymbolicLink()) {
          const stat = await fs.stat(fullPath).catch(() => null);
          isDir = Boolean(stat?.isDirectory());
        }

        if (!isDir) continue;

        if (entry.name.toLowerCase().endsWith(".app")) {
          const appName = entry.name.replace(/\.app$/i, "");
          // Prevent showing internal CoreServices helper apps (Finder allowed)
          if (dir.includes("CoreServices") && appName !== "Finder") {
            continue;
          }
          items.push({
            id: fullPath,
            name: appName,
            path: fullPath,
            type: "app",
            keywords: buildSearchKeywords(appName, [parentSubfolder]),
          });
        } else if (
          !dir.includes("CoreServices") &&
          !shouldSkipDirectory(entry.name)
        ) {
          const cleanFolderName = entry.name.replace(/\.localized$/i, "");
          const nextParent = parentSubfolder
            ? `${parentSubfolder} ${cleanFolderName}`
            : cleanFolderName;
          nestedPromises.push(collectDirApps(fullPath, nextParent));
        }
      }

      if (nestedPromises.length > 0) {
        const nestedResults = await Promise.all(nestedPromises);
        for (const nested of nestedResults) {
          items.push(...nested);
        }
      }
    } catch {
      // Safely ignore permission errors or non-existent directories
    }
    return items;
  }

  // Query Raycast's LaunchServices index and scan application directories concurrently
  const [indexedApps, dirResults] = await Promise.all([
    getApplications().catch(() => []),
    Promise.all(SCAN_DIRECTORIES.map((dir) => collectDirApps(dir))),
  ]);

  const candidates: AppItem[] = [];

  for (const dirApps of dirResults) {
    candidates.push(...dirApps);
  }

  const indexedCandidates = await Promise.all(
    indexedApps.map(async (app): Promise<AppItem | null> => {
      if (!app.path || !app.path.toLowerCase().endsWith(".app")) return null;
      // Exclude nested helper apps inside another .app bundle
      if (app.path.includes(".app/Contents/")) return null;
      // Exclude internal /System/Library helpers except Finder
      if (
        app.path.startsWith("/System/Library/") &&
        app.path !== "/System/Library/CoreServices/Finder.app"
      ) {
        return null;
      }
      const exists = await fs.access(app.path).then(
        () => true,
        () => false,
      );
      if (!exists) return null;

      const appName =
        app.name?.trim() || path.basename(app.path).replace(/\.app$/i, "");
      const bundleTail = app.bundleId?.split(".").pop();
      return {
        id: app.path,
        name: appName,
        path: app.path,
        type: "app",
        keywords: buildSearchKeywords(appName, [app.localizedName, bundleTail]),
      };
    }),
  );

  for (const app of indexedCandidates) {
    if (app) candidates.push(app);
  }

  // Resolve canonical paths concurrently without blocking the event loop
  const canonicalPaths = await Promise.all(
    candidates.map((app) => fs.realpath(app.path).catch(() => app.path)),
  );

  // Deduplicate by canonical path only so distinct apps with the same name are preserved
  for (let i = 0; i < candidates.length; i++) {
    const app = candidates[i];
    const canonicalPath = canonicalPaths[i];
    const existing = discoveredByCanonicalPath.get(canonicalPath);
    if (!existing) {
      discoveredByCanonicalPath.set(canonicalPath, app);
    } else {
      const mergedKeywords = Array.from(
        new Set([...(existing.keywords ?? []), ...(app.keywords ?? [])]),
      );
      discoveredByCanonicalPath.set(canonicalPath, {
        ...existing,
        keywords: mergedKeywords,
      });
    }
  }

  return Array.from(discoveredByCanonicalPath.values()).sort(
    (a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path),
  );
}

/**
 * Resolves the effective launch target for an item.
 * Appends `paneType=tab` to `obsidian://open` URIs (or `openmode=tab` to `obsidian://adv-uri`)
 * unless already specified, so notes open in a new Obsidian tab instead of overwriting the active tab.
 */
function resolveLaunchTarget(item: AppItem): string {
  if (getItemType(item) === "url") {
    const trimmed = item.path.trim();
    if (
      /^obsidian:\/\/open\b/i.test(trimmed) &&
      !/[?&]paneType=/i.test(trimmed)
    ) {
      const separator = trimmed.includes("?") ? "&" : "?";
      return `${trimmed}${separator}paneType=tab`;
    }
    if (
      /^obsidian:\/\/adv-uri\b/i.test(trimmed) &&
      !/[?&]openmode=/i.test(trimmed)
    ) {
      const separator = trimmed.includes("?") ? "&" : "?";
      return `${trimmed}${separator}openmode=tab`;
    }
    return trimmed;
  }
  return item.path;
}

/**
 * Opens a single app, URL, or Finder folder via Raycast API or macOS `open` command without shell interpolation.
 */
async function openSingleItem(item: AppItem): Promise<void> {
  const itemType = getItemType(item);
  const target = resolveLaunchTarget(item);

  if (itemType === "url") {
    const safeUrl = normalizeUrlInput(target);
    if (!safeUrl) {
      throw new Error(t.invalidUrlError);
    }
    // Pass custom Obsidian URIs directly via macOS `open` so query parameters are preserved verbatim
    if (/^obsidian:\/\//i.test(safeUrl)) {
      await execFileAsync("/usr/bin/open", [safeUrl]);
      return;
    }
    try {
      await raycastOpen(safeUrl);
    } catch {
      await execFileAsync("/usr/bin/open", [safeUrl]);
    }
    return;
  }

  if (!target.startsWith("/")) {
    throw new Error(t.invalidAppBundleMessage);
  }
  const stat = await fs.stat(target);
  if (!stat.isDirectory()) {
    throw new Error(t.invalidAppBundleMessage);
  }

  try {
    await raycastOpen(target);
  } catch {
    await execFileAsync("/usr/bin/open", [target]);
  }
}

/**
 * Launches the selected item, records usage statistics, and closes the Raycast window.
 */
export async function launchApp(
  app: AppItem,
  folderId?: string,
): Promise<boolean> {
  try {
    if (getItemType(app) === "url" && /^obsidian:\/\//i.test(app.path.trim())) {
      await ensureObsidianReady();
    }
    await openSingleItem(app);
    invalidateRunningAppsCache();
    await recordItemsLaunched([app.path], folderId).catch(() => {});
    await closeMainWindow();
    return true;
  } catch (error) {
    await showFailureToast(error, {
      title: t.launchFailedTitle,
    });
    return false;
  }
}

/**
 * Ensures Obsidian has finished launching AND has an active main window on screen
 * before sending obsidian:// URIs (handles both cold starts and folders that also launch Obsidian.app).
 */
async function ensureObsidianReady(): Promise<void> {
  const checkReadyScript = `
ObjC.import("AppKit");
ObjC.import("CoreGraphics");
function run() {
  const apps = $.NSWorkspace.sharedWorkspace.runningApplications;
  let obsidianPid = null;
  for (let i = 0; i < apps.count; i++) {
    const app = apps.objectAtIndex(i);
    if (app.terminated) continue;
    const url = app.bundleURL;
    if (!url || url.isNil()) continue;
    const p = ObjC.unwrap(url.path);
    if (p && p.toLowerCase().endsWith("/obsidian.app")) {
      if (!app.finishedLaunching) return "launching";
      obsidianPid = Number(app.processIdentifier);
      break;
    }
  }
  if (!obsidianPid) return "absent";

  const list = $.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, $.kCGNullWindowID);
  const nsArr = ObjC.castRefToObject(list);
  for (let i = 0; i < nsArr.count; i++) {
    const w = ObjC.deepUnwrap(nsArr.objectAtIndex(i));
    if (
      w &&
      Number(w.kCGWindowOwnerPID) === obsidianPid &&
      Number(w.kCGWindowLayer) === 0 &&
      w.kCGWindowBounds &&
      Number(w.kCGWindowBounds.Height) > 150
    ) {
      return "window_ready";
    }
  }
  return "launching";
}
`;

  const initialStatus = await runAppleScript(checkReadyScript, [], {
    language: "JavaScript",
  }).catch(() => "absent");
  if (initialStatus === "window_ready") {
    return;
  }

  await showToast({
    style: Toast.Style.Animated,
    title: t.startingObsidianToast,
  });

  if (initialStatus === "absent") {
    await execFileAsync("/usr/bin/open", ["-a", "Obsidian"]).catch(() => {});
  }

  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const status = await runAppleScript(checkReadyScript, [], {
      language: "JavaScript",
    }).catch(() => "absent");
    if (status === "window_ready") {
      // Allow Obsidian's renderer & URI listener to settle after the window first appears
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/**
 * Launches all items in a folder at once, records usage statistics, and reports accurate launch results.
 */
export async function launchAllApps(
  apps: AppItem[],
  folderName: string,
  folderId?: string,
): Promise<boolean> {
  if (!apps || apps.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: t.noAppsToLaunch,
    });
    return false;
  }

  const nonUrlItems = apps.filter((item) => getItemType(item) !== "url");
  const urlItems = apps.filter((item) => getItemType(item) === "url");
  const obsidianUrlItems = urlItems.filter((item) =>
    /^obsidian:\/\//i.test(item.path.trim()),
  );
  const standardUrlItems = urlItems.filter(
    (item) => !/^obsidian:\/\//i.test(item.path.trim()),
  );

  // Launch apps, Finder folders, and standard web URLs concurrently for fast startup
  const concurrentResults = await Promise.all(
    [...nonUrlItems, ...standardUrlItems].map(async (item) => {
      try {
        await openSingleItem(item);
        return { ok: true as const, name: item.name, path: item.path };
      } catch {
        return { ok: false as const, name: item.name, path: item.path };
      }
    }),
  );

  // If any obsidian:// URIs exist and Obsidian is closed, launch Obsidian first and wait until ready
  const obsidianResults: Array<{ ok: boolean; name: string; path: string }> =
    [];
  if (obsidianUrlItems.length > 0) {
    await ensureObsidianReady();
    for (let i = 0; i < obsidianUrlItems.length; i++) {
      const item = obsidianUrlItems[i];
      if (i > 0) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      try {
        await openSingleItem(item);
        obsidianResults.push({ ok: true, name: item.name, path: item.path });
      } catch {
        obsidianResults.push({ ok: false, name: item.name, path: item.path });
      }
    }
  }

  const results = [...concurrentResults, ...obsidianResults];

  const openedPaths = results.filter((r) => r.ok).map((r) => r.path);
  const openedCount = openedPaths.length;
  const failedApps = results.filter((r) => !r.ok).map((r) => r.name);

  if (openedCount > 0) {
    invalidateRunningAppsCache();
    await recordItemsLaunched(openedPaths, folderId).catch(() => {});
    await closeMainWindow();
  }

  if (openedCount === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: t.launchAllFailedTitle,
      message: t.launchAllFailedMessage(failedApps),
    });
    return false;
  }

  if (failedApps.length > 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: t.launchAllPartialTitle,
      message: t.launchAllPartialMessage(openedCount, failedApps),
    });
    return false;
  }

  await showToast({
    style: Toast.Style.Success,
    title: t.launchAllSuccessTitle,
    message: t.launchAllSuccessMessage(openedCount, folderName),
  });
  return true;
}
