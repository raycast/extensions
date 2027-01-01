import {
  closeMainWindow,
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
import {
  getCanonicalPath,
  getItemType,
  normalizeUrlInput,
} from "./itemHelpers";
import {
  createSafeCacheGetter,
  getCachedLnkTargetSync,
  IS_WINDOWS,
  isBlockedScriptPath,
  isLocalAbsolutePath,
  isWindowsShellAppTarget,
  normalizePathKey,
  resolveWindowsLnkTargets,
  resolveWindowsUwpExecutable,
  runWinPowerShell,
  stripAppExtension,
} from "./platform";
import {
  getRunningUserAppPaths,
  invalidateRunningAppsCache,
  isAppItemRunning,
  isProtectedApp,
} from "./processControl";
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
const getAppScanCache = createSafeCacheGetter(APP_SCAN_CACHE_NAMESPACE);
let cachedAppScan: { timestamp: number; items: AppItem[] } | null = null;
let pendingAppScanPromise: Promise<AppItem[]> | null = null;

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
    if (pendingAppScanPromise) {
      return pendingAppScanPromise;
    }
  } else if (pendingAppScanPromise) {
    // 강제 새로고침 시 이전 비강제 스캔이 끝난 뒤 최신 상태로 다시 스캔합니다.
    await pendingAppScanPromise.catch(() => {});
  }

  pendingAppScanPromise = performScanInstalledApps(forceRefresh)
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

// Windows 시작 메뉴에서 제거 도구/도움말/문서 링크를 앱 목록에서 걸러내기 위한 패턴
const WIN_UNINSTALLER_NAME_REGEX =
  /\b(uninstall|uninst|remove|setup|installer|readme|help|manual|documentation|release notes|visit website)\b|^unins\d+$/i;

/**
 * Windows Start Apps(Get-StartApps)에서 UWP AppUserModelId(`!<AppId>`) 목록을 조회합니다.
 */
async function fetchWindowsStartApps(): Promise<
  Array<{ name: string; appId: string }>
> {
  const psScript = `
$apps = @(Get-StartApps | Where-Object { $_.AppID -match '!' } | ForEach-Object {
  [PSCustomObject]@{ name = [string]$_.Name; appId = [string]$_.AppID }
})
$apps | ConvertTo-Json -Compress
`;
  try {
    const raw = await runWinPowerShell(psScript);
    const trimmed = raw.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return list
      .filter((x): x is { name: string; appId: string } =>
        Boolean(x && typeof x.name === "string" && typeof x.appId === "string"),
      )
      .map((x) => ({ name: x.name.trim(), appId: x.appId.trim() }))
      .filter((x) => Boolean(x.name && x.appId));
  } catch {
    return [];
  }
}

/**
 * Windows 환경에서 설치된 앱(`.exe`, `.lnk`, `.appref-ms`, Microsoft Store/UWP)을 스캔합니다.
 */
async function performScanInstalledAppsWindows(
  forceRefresh = false,
): Promise<AppItem[]> {
  const startMenuDirs = [
    path.win32.join(
      process.env.ProgramData || "C:\\ProgramData",
      "Microsoft\\Windows\\Start Menu\\Programs",
    ),
    path.win32.join(
      process.env.APPDATA || path.win32.join(os.homedir(), "AppData\\Roaming"),
      "Microsoft\\Windows\\Start Menu\\Programs",
    ),
  ];

  const visitedDirs = new Set<string>();
  const startMenuFiles: Array<{
    fullPath: string;
    name: string;
    subfolder?: string;
  }> = [];

  async function collectStartMenu(
    dir: string,
    parentSubfolder?: string,
  ): Promise<void> {
    const key = normalizePathKey(dir);
    if (visitedDirs.has(key) || visitedDirs.size >= MAX_SCANNED_DIRECTORIES) {
      return;
    }
    visitedDirs.add(key);

    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      const subdirs: Promise<void>[] = [];

      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue;
        const fullPath = path.win32.join(dir, entry.name);

        if (entry.isDirectory()) {
          const nextParent = parentSubfolder
            ? `${parentSubfolder} ${entry.name}`
            : entry.name;
          subdirs.push(collectStartMenu(fullPath, nextParent));
        } else if (entry.isFile() && /\.(lnk|appref-ms)$/i.test(entry.name)) {
          const cleanName = stripAppExtension(entry.name);
          if (WIN_UNINSTALLER_NAME_REGEX.test(cleanName)) continue;
          startMenuFiles.push({
            fullPath,
            name: cleanName,
            subfolder: parentSubfolder,
          });
        }
      }

      if (subdirs.length > 0) {
        await Promise.all(subdirs);
      }
    } catch {
      // 접근 권한이 없거나 존재하지 않는 시작 메뉴 폴더는 무시
    }
  }

  const [indexedApps, uwpStartApps] = await Promise.all([
    getApplications().catch(() => []),
    fetchWindowsStartApps(),
    Promise.all(startMenuDirs.map((dir) => collectStartMenu(dir))),
  ]);

  const familyToFullAppId = new Map<string, string>();
  for (const { appId } of uwpStartApps) {
    const family = appId.split("!")[0]?.toLowerCase();
    if (family && !familyToFullAppId.has(family)) {
      familyToFullAppId.set(family, appId);
    }
  }
  const coveredFamilies = new Set<string>();

  // .lnk 바로가기의 실제 대상(.exe)을 일괄 해석하여 중복 제거 및 제거 프로그램 필터링에 활용
  // (Refresh App List 시 indexedApps에 포함된 .lnk도 함께 최신화)
  const lnkPaths = Array.from(
    new Set([
      ...startMenuFiles
        .filter((f) => /\.lnk$/i.test(f.fullPath))
        .map((f) => f.fullPath),
      ...indexedApps
        .map((app) => app.path?.trim() || "")
        .filter((p) => /\.lnk$/i.test(p)),
    ]),
  );
  const lnkMap = await resolveWindowsLnkTargets(lnkPaths, forceRefresh);

  const candidates: Array<{ item: AppItem; dedupeKey: string }> = [];

  for (const entry of startMenuFiles) {
    if (/\.lnk$/i.test(entry.fullPath)) {
      const info = lnkMap.get(normalizePathKey(entry.fullPath));
      if (info) {
        if (/\s\/(?:uninstall|x)\b/i.test(info.arguments)) continue;
        if (info.targetPath) {
          const targetBase = stripAppExtension(
            path.win32.basename(info.targetPath),
          );
          if (WIN_UNINSTALLER_NAME_REGEX.test(targetBase)) continue;
          if (isBlockedScriptPath(info.targetPath)) continue;
        }
      }
      const dedupeTarget =
        info?.targetPath && !info.arguments ? info.targetPath : entry.fullPath;
      candidates.push({
        item: {
          id: entry.fullPath,
          name: entry.name,
          path: entry.fullPath,
          type: "app",
          keywords: buildSearchKeywords(entry.name, [entry.subfolder]),
        },
        dedupeKey: normalizePathKey(dedupeTarget),
      });
    } else {
      candidates.push({
        item: {
          id: entry.fullPath,
          name: entry.name,
          path: entry.fullPath,
          type: "app",
          keywords: buildSearchKeywords(entry.name, [entry.subfolder]),
        },
        dedupeKey: normalizePathKey(entry.fullPath),
      });
    }
  }

  const indexedCandidates = await Promise.all(
    indexedApps.map(async (app) => {
      const rawPath = app.path?.trim() || "";
      const windowsAppId = app.windowsAppId?.trim();
      const appName =
        app.name?.trim() ||
        (rawPath ? stripAppExtension(path.win32.basename(rawPath)) : "");
      if (!appName || WIN_UNINSTALLER_NAME_REGEX.test(appName)) return null;

      if (
        rawPath &&
        /\.(exe|lnk|appref-ms)$/i.test(rawPath) &&
        !isBlockedScriptPath(rawPath)
      ) {
        const exists = await fs.access(rawPath).then(
          () => true,
          () => false,
        );
        if (exists) {
          if (windowsAppId) {
            coveredFamilies.add(windowsAppId.split("!")[0].toLowerCase());
          }
          return {
            item: {
              id: rawPath,
              name: appName,
              path: rawPath,
              type: "app" as const,
              windowsAppId,
              keywords: buildSearchKeywords(appName, [
                app.localizedName,
                windowsAppId,
              ]),
            },
            dedupeKey: normalizePathKey(rawPath),
          };
        }
      }

      // .exe 경로가 없거나 접근할 수 없는 UWP/Store 앱은 shell:AppsFolder\<AppUserModelId> 형태로 등록
      if (windowsAppId) {
        const fullAppId = windowsAppId.includes("!")
          ? windowsAppId
          : (familyToFullAppId.get(windowsAppId.toLowerCase()) ??
            `${windowsAppId}!App`);
        coveredFamilies.add(fullAppId.split("!")[0].toLowerCase());
        const shellTarget = `shell:AppsFolder\\${fullAppId}`;
        return {
          item: {
            id: shellTarget,
            name: appName,
            path: shellTarget,
            type: "app" as const,
            windowsAppId: fullAppId,
            keywords: buildSearchKeywords(appName, [
              app.localizedName,
              fullAppId,
            ]),
          },
          dedupeKey: normalizePathKey(shellTarget),
        };
      }
      return null;
    }),
  );
  for (const entry of indexedCandidates) {
    if (entry) candidates.push(entry);
  }

  for (const uwp of uwpStartApps) {
    if (
      WIN_UNINSTALLER_NAME_REGEX.test(uwp.name) ||
      /!(?:WebExperienceHost|CrossDeviceResume)$/i.test(uwp.appId)
    ) {
      continue;
    }
    const family = uwp.appId.split("!")[0].toLowerCase();
    if (coveredFamilies.has(family)) {
      continue;
    }
    const shellTarget = `shell:AppsFolder\\${uwp.appId}`;
    candidates.push({
      item: {
        id: shellTarget,
        name: uwp.name,
        path: shellTarget,
        type: "app",
        windowsAppId: uwp.appId,
        keywords: buildSearchKeywords(uwp.name, [uwp.appId]),
      },
      dedupeKey: normalizePathKey(shellTarget),
    });
  }

  const discovered = new Map<string, AppItem>();
  for (const { item, dedupeKey } of candidates) {
    const existing = discovered.get(dedupeKey);
    if (!existing) {
      discovered.set(dedupeKey, item);
    } else {
      const mergedKeywords = Array.from(
        new Set([...(existing.keywords ?? []), ...(item.keywords ?? [])]),
      );
      discovered.set(dedupeKey, {
        ...existing,
        windowsAppId: existing.windowsAppId ?? item.windowsAppId,
        keywords: mergedKeywords,
      });
    }
  }

  return Array.from(discovered.values()).sort(
    (a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path),
  );
}

async function performScanInstalledApps(
  forceRefresh = false,
): Promise<AppItem[]> {
  if (IS_WINDOWS) {
    return performScanInstalledAppsWindows(forceRefresh);
  }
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

export interface BrowserOption {
  name: string;
  path: string;
}

const BROWSER_NAME_FALLBACK_REGEX =
  /\b(chrome|edge|firefox|brave|arc|opera|vivaldi|safari|orion|zen|whale|duckduckgo|waterfox|librewolf|floorp|thorium|chromium|comet|dia|tor browser)\b/i;

const KNOWN_BROWSER_BUNDLE_IDS = new Set([
  "com.apple.safari",
  "com.google.chrome",
  "com.google.chrome.canary",
  "company.thebrowser.browser",
  "company.thebrowser.dia",
  "org.mozilla.firefox",
  "org.mozilla.firefoxdeveloperedition",
  "com.brave.browser",
  "com.microsoft.edgemac",
  "com.operasoftware.opera",
  "com.operasoftware.operagx",
  "com.vivaldi.vivaldi",
  "com.kagi.kagimacos",
  "app.zen-browser.zen",
  "com.sigmaos.sigmaos.macos",
  "ai.perplexity.comet",
  "com.naver.whale",
  "com.duckduckgo.macos.browser",
  "org.torproject.torbrowser",
  "net.waterfox.waterfox",
  "org.mozilla.librewolf",
  "one.ablaze.floorp",
]);

const NON_BROWSER_EXCLUDE_REGEX =
  /\b(webview\d*|remote desktop|updater|helper|driver|installer|uninstaller|crashpad)\b/i;

export function isBrowserCandidate(name: string, bundleId?: string): boolean {
  if (NON_BROWSER_EXCLUDE_REGEX.test(name)) {
    return false;
  }
  if (bundleId && KNOWN_BROWSER_BUNDLE_IDS.has(bundleId.toLowerCase())) {
    return true;
  }
  return BROWSER_NAME_FALLBACK_REGEX.test(name);
}

const WINDOWS_SHELL_HOST_EXES = new Set([
  "applicationframehost.exe",
  "textinputhost.exe",
  "searchhost.exe",
  "shellexperiencehost.exe",
  "startmenuexperiencehost.exe",
  "lockapp.exe",
  "widgets.exe",
  "widgetservice.exe",
  "systemsettings.exe",
]);

const CANONICAL_BROWSER_EXE_NAMES: Record<string, string> = {
  chrome: "Google Chrome",
  msedge: "Microsoft Edge",
  brave: "Brave Browser",
  firefox: "Firefox",
  opera: "Opera",
  vivaldi: "Vivaldi",
  arc: "Arc",
  zen: "Zen",
  waterfox: "Waterfox",
  librewolf: "LibreWolf",
  floorp: "Floorp",
  thorium: "Thorium",
  chromium: "Chromium",
  whale: "Whale",
  duckduckgo: "DuckDuckGo",
};

const BROWSER_PROFILE_ARG_REGEX =
  /(?:--profile-directory|--user-data-dir|--app=|(?:^|\s)-p(?:\s|$))/i;

const INSTALLED_BROWSERS_CACHE_TTL_MS = 60_000;
let cachedInstalledBrowsers: {
  timestamp: number;
  items: BrowserOption[];
} | null = null;
let pendingInstalledBrowsersPromise: Promise<BrowserOption[]> | null = null;

function normalizeBrowserArgs(args?: string): string {
  return (args ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function invalidateInstalledBrowsersCache(): void {
  cachedInstalledBrowsers = null;
  pendingInstalledBrowsersPromise = null;
}

export function isWindowsProfileShortcut(
  appPath: string,
  lnkMap?: Map<string, { targetPath: string; arguments: string }>,
): boolean {
  if (!IS_WINDOWS || !/\.lnk$/i.test(appPath)) {
    return false;
  }
  const info =
    lnkMap?.get(normalizePathKey(appPath)) ?? getCachedLnkTargetSync(appPath);
  return Boolean(
    info?.arguments && BROWSER_PROFILE_ARG_REGEX.test(info.arguments),
  );
}

export function findMatchingBrowser(
  browserTarget: string | undefined,
  browsers: readonly BrowserOption[],
): BrowserOption | undefined {
  const trimmed = browserTarget?.trim();
  if (
    !trimmed ||
    trimmed.length > 512 ||
    /[\r\n\0]/.test(trimmed) ||
    isBlockedScriptPath(trimmed) ||
    browsers.length === 0
  ) {
    return undefined;
  }

  const savedKey = normalizePathKey(trimmed);
  const savedCanonical = !IS_WINDOWS ? getCanonicalPath(trimmed) : "";
  const isBareName = !/[/\\:]/.test(trimmed);
  const savedNameLower = trimmed.toLowerCase();

  for (const b of browsers) {
    if (normalizePathKey(b.path) === savedKey) {
      return b;
    }
  }
  if (!IS_WINDOWS) {
    for (const b of browsers) {
      if (getCanonicalPath(b.path) === savedCanonical) {
        return b;
      }
    }
  }
  if (isBareName) {
    for (const b of browsers) {
      if (b.name.toLowerCase() === savedNameLower) {
        return b;
      }
    }
    for (const b of browsers) {
      const baseName = stripAppExtension(
        path.basename(b.path.replace(/\\/g, "/")),
      ).toLowerCase();
      if (baseName === savedNameLower) {
        return b;
      }
    }
  }

  if (!IS_WINDOWS) {
    return undefined;
  }

  const savedLnkInfo = /\.lnk$/i.test(trimmed)
    ? getCachedLnkTargetSync(trimmed)
    : null;
  const savedTargetKey = savedLnkInfo?.targetPath
    ? normalizePathKey(savedLnkInfo.targetPath)
    : isLocalAbsolutePath(trimmed) && /\.exe$/i.test(trimmed)
      ? savedKey
      : undefined;
  if (!savedTargetKey) {
    return undefined;
  }

  const savedHasProfileArgs = Boolean(
    savedLnkInfo?.arguments &&
    BROWSER_PROFILE_ARG_REGEX.test(savedLnkInfo.arguments),
  );
  if (savedHasProfileArgs) {
    const savedNormArgs = normalizeBrowserArgs(savedLnkInfo?.arguments);
    return browsers.find((b) => {
      if (!/\.lnk$/i.test(b.path)) return false;
      const bInfo = getCachedLnkTargetSync(b.path);
      return Boolean(
        bInfo?.targetPath &&
        normalizePathKey(bInfo.targetPath) === savedTargetKey &&
        normalizeBrowserArgs(bInfo.arguments) === savedNormArgs,
      );
    });
  }

  const exactExeMatch = browsers.find(
    (b) => normalizePathKey(b.path) === savedTargetKey,
  );
  if (exactExeMatch) {
    return exactExeMatch;
  }

  return browsers.find((b) => {
    if (!/\.lnk$/i.test(b.path)) return false;
    const bInfo = getCachedLnkTargetSync(b.path);
    return Boolean(
      bInfo?.targetPath &&
      normalizePathKey(bInfo.targetPath) === savedTargetKey &&
      (!bInfo.arguments || !BROWSER_PROFILE_ARG_REGEX.test(bInfo.arguments)),
    );
  });
}

export function resolveImportedBrowserTarget(
  browserTarget: string | undefined,
  browsers: readonly BrowserOption[],
): string | undefined {
  const trimmed = browserTarget?.trim();
  if (
    !trimmed ||
    trimmed.length > 512 ||
    /[\r\n\0]/.test(trimmed) ||
    isBlockedScriptPath(trimmed)
  ) {
    return undefined;
  }

  const matched = findMatchingBrowser(trimmed, browsers);
  if (matched) {
    return matched.path;
  }
  if (isWindowsShellAppTarget(trimmed)) {
    return undefined;
  }

  const rawBase = stripAppExtension(
    path.basename(trimmed.replace(/\\/g, "/")),
  ).trim();
  const candidate =
    CANONICAL_BROWSER_EXE_NAMES[rawBase.toLowerCase()] ?? rawBase;
  if (
    candidate.length > 0 &&
    candidate.length <= 128 &&
    !/[/\\:]/.test(candidate) &&
    isBrowserCandidate(candidate)
  ) {
    return candidate;
  }
  return undefined;
}

export function isUsableBrowserTarget(
  browserTarget?: string,
  browsers: readonly BrowserOption[] = [],
): boolean {
  const matched = findMatchingBrowser(browserTarget, browsers);
  if (!matched || isBlockedScriptPath(matched.path)) {
    return false;
  }
  if (IS_WINDOWS && isWindowsShellAppTarget(matched.path)) {
    return true;
  }
  return isLocalAbsolutePath(matched.path) && fsSync.existsSync(matched.path);
}

export async function resolveVerifiedBrowserTarget(
  browserTarget?: string,
): Promise<string | undefined> {
  const cachedMatched = findMatchingBrowser(
    browserTarget,
    await getInstalledBrowsers(),
  );
  if (
    cachedMatched &&
    isUsableBrowserTarget(cachedMatched.path, [cachedMatched])
  ) {
    return cachedMatched.path;
  }
  const freshMatched = findMatchingBrowser(
    browserTarget,
    await getInstalledBrowsers(true),
  );
  if (
    !freshMatched ||
    !isUsableBrowserTarget(freshMatched.path, [freshMatched])
  ) {
    return undefined;
  }
  return freshMatched.path;
}

function resolveCanonicalAppKey(
  appPath: string,
  lnkMap: Map<string, { targetPath: string; arguments: string }>,
  ignoreNonProfileArgs: boolean,
): string {
  const key = normalizePathKey(appPath);
  if (!IS_WINDOWS) {
    return getCanonicalPath(appPath);
  }
  if (/\.lnk$/i.test(appPath)) {
    const info = lnkMap.get(key) ?? getCachedLnkTargetSync(appPath);
    if (info?.targetPath) {
      const hasDistinctArgs = ignoreNonProfileArgs
        ? Boolean(
            info.arguments && BROWSER_PROFILE_ARG_REGEX.test(info.arguments),
          )
        : Boolean(info.arguments);
      if (!hasDistinctArgs) {
        return normalizePathKey(info.targetPath);
      }
    }
  }
  return key;
}

export async function getInstalledBrowsers(
  forceRefresh = false,
): Promise<BrowserOption[]> {
  if (
    !forceRefresh &&
    cachedInstalledBrowsers &&
    Date.now() - cachedInstalledBrowsers.timestamp <
      INSTALLED_BROWSERS_CACHE_TTL_MS
  ) {
    return cachedInstalledBrowsers.items;
  }
  if (!forceRefresh && pendingInstalledBrowsersPromise) {
    return pendingInstalledBrowsersPromise;
  }
  if (forceRefresh && pendingInstalledBrowsersPromise) {
    await pendingInstalledBrowsersPromise.catch(() => {});
  }

  pendingInstalledBrowsersPromise = (async () => {
    const byKey = new Map<string, BrowserOption>();
    const seenCanonical = new Set<string>();
    const [urlApps, scannedApps] = await Promise.all([
      getApplications("https://example.com").catch(() => []),
      scanInstalledApps(forceRefresh).catch(() => []),
    ]);
    const allApps =
      urlApps.length === 0 ? await getApplications().catch(() => []) : [];

    let lnkMap = new Map<string, { targetPath: string; arguments: string }>();
    if (IS_WINDOWS) {
      const lnkPaths = Array.from(
        new Set(
          [...urlApps, ...allApps, ...scannedApps]
            .filter((a) =>
              isBrowserCandidate(
                a.name?.trim() || "",
                "bundleId" in a ? a.bundleId : undefined,
              ),
            )
            .map((a) => a.path?.trim() || "")
            .filter((p) => /\.lnk$/i.test(p)),
        ),
      );
      if (lnkPaths.length > 0) {
        lnkMap = await resolveWindowsLnkTargets(lnkPaths);
      }
    }

    const addIfBrowser = (
      name?: string,
      appPath?: string,
      bundleId?: string,
    ) => {
      const cleanName = name?.trim();
      const cleanPath = appPath?.trim();
      if (!cleanName || !cleanPath) return;
      if (!isBrowserCandidate(cleanName, bundleId)) return;
      const key = normalizePathKey(cleanPath);
      const canonicalKey = resolveCanonicalAppKey(cleanPath, lnkMap, true);
      if (byKey.has(key) || seenCanonical.has(canonicalKey)) return;
      byKey.set(key, { name: cleanName, path: cleanPath });
      seenCanonical.add(canonicalKey);
    };

    for (const app of urlApps) {
      addIfBrowser(app.name, app.path, app.bundleId);
    }
    for (const app of allApps) {
      addIfBrowser(app.name, app.path, app.bundleId);
    }
    for (const app of scannedApps) {
      addIfBrowser(app.name, app.path);
    }

    const items = Array.from(byKey.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    cachedInstalledBrowsers = { timestamp: Date.now(), items };
    return items;
  })();

  try {
    return await pendingInstalledBrowsersPromise;
  } finally {
    pendingInstalledBrowsersPromise = null;
  }
}

export async function getRunningAppItems(): Promise<AppItem[]> {
  invalidateRunningAppsCache();
  const [runningPaths, installedApps] = await Promise.all([
    getRunningUserAppPaths(),
    scanInstalledApps(),
  ]);

  let lnkMap = new Map<string, { targetPath: string; arguments: string }>();
  if (IS_WINDOWS) {
    const uncachedLnks = installedApps
      .map((a) => a.path)
      .filter((p) => /\.lnk$/i.test(p) && !getCachedLnkTargetSync(p));
    if (uncachedLnks.length > 0) {
      lnkMap = await resolveWindowsLnkTargets(uncachedLnks);
    }
  }

  const byKey = new Map<string, AppItem>();
  const seenCanonical = new Set<string>();

  const orderedInstalledApps = IS_WINDOWS
    ? [
        ...installedApps.filter(
          (app) => !isWindowsProfileShortcut(app.path, lnkMap),
        ),
        ...installedApps.filter((app) =>
          isWindowsProfileShortcut(app.path, lnkMap),
        ),
      ]
    : installedApps;

  for (const app of orderedInstalledApps) {
    if (isProtectedApp(app.path) || !isAppItemRunning(app, runningPaths)) {
      continue;
    }
    const key = normalizePathKey(app.path);
    const canonicalKey = resolveCanonicalAppKey(app.path, lnkMap, false);
    if (byKey.has(key) || seenCanonical.has(canonicalKey)) continue;
    byKey.set(key, app);
    seenCanonical.add(canonicalKey);
  }

  if (IS_WINDOWS) {
    for (const rawPath of runningPaths) {
      if (
        !rawPath.toLowerCase().endsWith(".exe") ||
        isProtectedApp(rawPath) ||
        isBlockedScriptPath(rawPath)
      ) {
        continue;
      }
      const base = path.win32.basename(rawPath).toLowerCase();
      if (WINDOWS_SHELL_HOST_EXES.has(base)) {
        continue;
      }
      const key = normalizePathKey(rawPath);
      if (byKey.has(key) || seenCanonical.has(key)) continue;
      if (!fsSync.existsSync(rawPath)) continue;
      const appName = stripAppExtension(path.win32.basename(rawPath));
      byKey.set(key, {
        id: rawPath,
        name: appName,
        path: rawPath,
        type: "app",
        keywords: buildSearchKeywords(appName),
      });
      seenCanonical.add(key);
    }
  } else {
    for (const rawPath of runningPaths) {
      if (
        !rawPath.toLowerCase().endsWith(".app") ||
        rawPath.includes(".app/Contents/") ||
        rawPath.startsWith("/System/Library/") ||
        isProtectedApp(rawPath) ||
        !fsSync.existsSync(rawPath)
      ) {
        continue;
      }
      const key = normalizePathKey(rawPath);
      const canonicalKey = getCanonicalPath(rawPath);
      if (byKey.has(key) || seenCanonical.has(canonicalKey)) continue;
      const appName = stripAppExtension(path.basename(rawPath));
      byKey.set(key, {
        id: rawPath,
        name: appName,
        path: rawPath,
        type: "app",
        keywords: buildSearchKeywords(appName),
      });
      seenCanonical.add(canonicalKey);
    }
  }

  return Array.from(byKey.values()).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

async function openWindowsMsSettings(): Promise<void> {
  try {
    await raycastOpen("ms-settings:");
  } catch {
    await runWinPowerShell('Start-Process -FilePath "ms-settings:"');
  }
}

async function openUrlWithCustomBrowser(
  safeUrl: string,
  browserTarget: string,
): Promise<boolean> {
  if (IS_WINDOWS && isWindowsShellAppTarget(browserTarget)) {
    const uwpExe = await resolveWindowsUwpExecutable(browserTarget);
    if (!uwpExe || isBlockedScriptPath(uwpExe)) {
      // UWP 브라우저가 설치되어 있지 않거나 실행 파일을 찾을 수 없으면 시스템 기본 브라우저로 폴백
      return false;
    }
    try {
      await raycastOpen(safeUrl, uwpExe);
      return true;
    } catch {
      try {
        await runWinPowerShell(
          "Start-Process -FilePath $env:BROWSER_APP -ArgumentList @($env:TARGET_URI)",
          { BROWSER_APP: uwpExe, TARGET_URI: safeUrl },
        );
        return true;
      } catch {
        return false;
      }
    }
  }

  try {
    await raycastOpen(safeUrl, browserTarget);
    return true;
  } catch {
    try {
      if (!IS_WINDOWS) {
        await execFileAsync("/usr/bin/open", ["-a", browserTarget, safeUrl]);
        return true;
      }
      let resolvedBrowser = browserTarget;
      let lnkArgs = "";
      if (/\.lnk$/i.test(browserTarget)) {
        const lnkMap = await resolveWindowsLnkTargets([browserTarget]);
        const info =
          lnkMap.get(normalizePathKey(browserTarget)) ??
          getCachedLnkTargetSync(browserTarget);
        if (info?.targetPath) {
          resolvedBrowser = info.targetPath;
          lnkArgs = info.arguments || "";
        }
      }
      if (isBlockedScriptPath(resolvedBrowser)) {
        return false;
      }
      if (lnkArgs.trim()) {
        await runWinPowerShell(
          '$argList = "$($env:LNK_ARGS) `"$($env:TARGET_URI)`""; Start-Process -FilePath $env:BROWSER_APP -ArgumentList $argList',
          {
            BROWSER_APP: resolvedBrowser,
            LNK_ARGS: lnkArgs,
            TARGET_URI: safeUrl,
          },
        );
      } else {
        await runWinPowerShell(
          "Start-Process -FilePath $env:BROWSER_APP -ArgumentList @($env:TARGET_URI)",
          { BROWSER_APP: resolvedBrowser, TARGET_URI: safeUrl },
        );
      }
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Opens a single app, URL, or Finder/File Explorer folder cleanly on macOS and Windows.
 */
async function openSingleItem(item: AppItem): Promise<void> {
  const itemType = getItemType(item);
  const target = resolveLaunchTarget(item);

  if (itemType === "url") {
    const safeUrl = normalizeUrlInput(target);
    if (!safeUrl) {
      throw new Error(t.invalidUrlError);
    }
    const browserTarget = item.openWithApp?.trim();
    if (browserTarget && /^https?:\/\//i.test(safeUrl)) {
      const verifiedBrowser = await resolveVerifiedBrowserTarget(browserTarget);
      if (verifiedBrowser) {
        const handled = await openUrlWithCustomBrowser(
          safeUrl,
          verifiedBrowser,
        );
        if (handled) return;
      }
    }
    if (IS_WINDOWS) {
      // &paneType=tab 같은 쿼리 파라미터가 cmd.exe에서 잘리지 않도록 PowerShell Start-Process로 실행
      if (/^obsidian:\/\//i.test(safeUrl)) {
        await runWinPowerShell("Start-Process -FilePath $env:TARGET_URI", {
          TARGET_URI: safeUrl,
        });
        return;
      }
      try {
        await raycastOpen(safeUrl);
      } catch {
        await runWinPowerShell("Start-Process -FilePath $env:TARGET_URI", {
          TARGET_URI: safeUrl,
        });
      }
      return;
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

  if (IS_WINDOWS) {
    // Windows 설정(ImmersiveControlPanel\SystemSettings.exe)은 직접 실행이 불가하므로 ms-settings: URI로 실행
    if (
      /\\immersivecontrolpanel\\systemsettings\.exe$/i.test(target) ||
      (isWindowsShellAppTarget(target) &&
        /^shell:AppsFolder\\windows\.immersivecontrolpanel_/i.test(target))
    ) {
      await openWindowsMsSettings();
      return;
    }

    // Microsoft Store/UWP 앱(shell:AppsFolder\...)은 AppUserModelId 보정 후 Start-Process로 실행
    if (isWindowsShellAppTarget(target)) {
      const launchShellScript = `
$t = $env:SHELL_TARGET
if ($t -match '^shell:AppsFolder\\\\[^!]+$') {
  $prefix = $t.Substring(17)
  $m = Get-StartApps | Where-Object { $_.AppID -like "$prefix!*" } | Select-Object -First 1
  if ($m -and $m.AppID) {
    $t = "shell:AppsFolder\\$($m.AppID)"
  } else {
    $t = "$t!App"
  }
}
Start-Process -FilePath $t
`;
      await runWinPowerShell(launchShellScript, { SHELL_TARGET: target });
      return;
    }

    if (!isLocalAbsolutePath(target) || isBlockedScriptPath(target)) {
      throw new Error(t.invalidAppBundleMessage);
    }
    const stat = await fs.stat(target);
    const isValidWinTarget = stat.isDirectory() || stat.isFile();
    if (!isValidWinTarget) {
      throw new Error(t.invalidAppBundleMessage);
    }

    try {
      await raycastOpen(target);
    } catch {
      if (item.windowsAppId) {
        try {
          await raycastOpen(item.windowsAppId);
          return;
        } catch {
          // Fall through to Start-Process
        }
      }
      await runWinPowerShell("Start-Process -FilePath $env:TARGET_PATH", {
        TARGET_PATH: target,
      });
    }
    return;
  }

  if (!target.startsWith("/") || isBlockedScriptPath(target)) {
    throw new Error(t.invalidAppBundleMessage);
  }
  const stat = await fs.stat(target);
  if (!stat.isDirectory() && !stat.isFile()) {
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
  if (IS_WINDOWS) {
    const checkWinObsidianScript = `
$procs = @(Get-Process -Name "Obsidian" -ErrorAction SilentlyContinue)
if ($procs.Count -eq 0) {
  Write-Output "absent"
  exit 0
}
foreach ($p in $procs) {
  if ($p.MainWindowHandle -ne [IntPtr]::Zero) {
    Write-Output "window_ready"
    exit 0
  }
}
Write-Output "launching"
`;
    const initialStatus = await runWinPowerShell(checkWinObsidianScript)
      .then((s) => s.trim())
      .catch(() => "absent");
    if (initialStatus === "window_ready") {
      return;
    }

    await showToast({
      style: Toast.Style.Animated,
      title: t.startingObsidianToast,
    });

    if (initialStatus === "absent") {
      const candidateExes = [
        path.win32.join(
          process.env.LOCALAPPDATA ||
            path.win32.join(os.homedir(), "AppData\\Local"),
          "Programs\\Obsidian\\Obsidian.exe",
        ),
        path.win32.join(
          process.env.ProgramFiles || "C:\\Program Files",
          "Obsidian\\Obsidian.exe",
        ),
      ];
      const existingExe = candidateExes.find((exe) => fsSync.existsSync(exe));
      if (existingExe) {
        await runWinPowerShell("Start-Process -FilePath $env:OBSIDIAN_EXE", {
          OBSIDIAN_EXE: existingExe,
        }).catch(() => {});
      } else {
        await runWinPowerShell('Start-Process -FilePath "obsidian://"').catch(
          () => {},
        );
      }
    }

    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      const status = await runWinPowerShell(checkWinObsidianScript)
        .then((s) => s.trim())
        .catch(() => "absent");
      if (status === "window_ready") {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return;
  }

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

  const launchableApps = apps.filter((item) => !item.excludeFromLaunchAll);
  if (launchableApps.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: t.allItemsExcludedFromLaunchAll,
    });
    return false;
  }

  const nonUrlItems = launchableApps.filter(
    (item) => getItemType(item) !== "url",
  );
  const urlItems = launchableApps.filter((item) => getItemType(item) === "url");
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
