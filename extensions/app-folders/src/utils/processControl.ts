import { showToast, Toast } from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";
import { execFile } from "child_process";
import path from "path";
import { promisify } from "util";
import { AppItem } from "../types";
import { t } from "./i18n";
import { getCanonicalPath, getItemType } from "./itemHelpers";
import { getMirrorCache } from "./storage";

const execFileAsync = promisify(execFile);

const PROTECTED_BUNDLES = new Set(["Finder.app", "Raycast.app"]);

// Short-lived cache so rapid re-renders don't spawn ps repeatedly
const RUNNING_APPS_CACHE_TTL_MS = 3000;
const RUNNING_APPS_MIRROR_KEY = "running_apps_v1";
let cachedRunningApps: { timestamp: number; paths: Set<string> } | null = null;
let lastPersistedRunningAppsJson: string | null = null;
let pendingRunningAppsPromise: Promise<Set<string>> | null = null;

function isProtectedBundle(appPath: string): boolean {
  return PROTECTED_BUNDLES.has(path.basename(appPath));
}

/**
 * Invalidates the cached running-app set after launching or quitting apps.
 */
export function invalidateRunningAppsCache(): void {
  cachedRunningApps = null;
}

/**
 * Returns the cached running-app path set synchronously (from RAM or disk Cache mirror)
 * so cold worker launches render running indicators on Frame 1 without flickering.
 */
export function getCachedRunningAppPathsSync(): Set<string> | null {
  if (
    cachedRunningApps &&
    Date.now() - cachedRunningApps.timestamp < RUNNING_APPS_CACHE_TTL_MS
  ) {
    return cachedRunningApps.paths;
  }
  try {
    const raw = getMirrorCache()?.get(RUNNING_APPS_MIRROR_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        lastPersistedRunningAppsJson = raw;
        return new Set(
          parsed.filter((p): p is string => typeof p === "string"),
        );
      }
    }
  } catch {
    // Ignore disk cache read error
  }
  return null;
}

/**
 * Queries macOS for all currently running `.app` bundle paths via fast `ps`.
 */
export async function getRunningAppPaths(): Promise<Set<string>> {
  const now = Date.now();
  if (
    cachedRunningApps &&
    now - cachedRunningApps.timestamp < RUNNING_APPS_CACHE_TTL_MS
  ) {
    return cachedRunningApps.paths;
  }
  if (pendingRunningAppsPromise) {
    return pendingRunningAppsPromise;
  }

  pendingRunningAppsPromise = (async () => {
    try {
      const { stdout } = await execFileAsync("/bin/ps", ["-axo", "comm"]);
      const result = new Set<string>();
      for (const line of stdout.split("\n")) {
        const idx = line.indexOf(".app/Contents/MacOS/");
        if (idx === -1) continue;
        // Exclude nested helper apps inside another .app bundle
        const bundlePath = line.slice(0, idx + 4).trim();
        if (!bundlePath || bundlePath.slice(0, -4).includes(".app/")) continue;
        result.add(bundlePath);
      }
      cachedRunningApps = { timestamp: Date.now(), paths: result };

      const serialized = JSON.stringify(Array.from(result).sort());
      if (lastPersistedRunningAppsJson !== serialized) {
        lastPersistedRunningAppsJson = serialized;
        getMirrorCache()?.set(RUNNING_APPS_MIRROR_KEY, serialized);
      }
      return result;
    } catch {
      return new Set<string>();
    } finally {
      pendingRunningAppsPromise = null;
    }
  })();

  return pendingRunningAppsPromise;
}

/**
 * Gracefully terminates a single running macOS application via NSRunningApplication.terminate.
 */
export async function quitSingleApp(app: AppItem): Promise<boolean> {
  if (getItemType(app) !== "app" || isProtectedBundle(app.path)) {
    return false;
  }

  const jxaScript = `
ObjC.import("AppKit");
function run(argv) {
  const targets = new Set(argv);
  const running = $.NSWorkspace.sharedWorkspace.runningApplications;
  let quitCount = 0;
  for (let i = 0; i < running.count; i++) {
    const app = running.objectAtIndex(i);
    if (app.terminated) continue;
    const url = app.bundleURL;
    if (!url || url.isNil()) continue;
    const p = ObjC.unwrap(url.path);
    if (!p) continue;
    const resolved = ObjC.unwrap($(p).stringByResolvingSymlinksInPath);
    if (targets.has(p) || (resolved && targets.has(resolved))) {
      if (app.terminate) {
        quitCount += 1;
      }
    }
  }
  return String(quitCount);
}
`;

  try {
    const result = await runAppleScript(
      jxaScript,
      [getCanonicalPath(app.path), app.path],
      { language: "JavaScript" },
    );
    const count = parseInt(result, 10) || 0;
    if (count > 0) {
      invalidateRunningAppsCache();
      await showToast({
        style: Toast.Style.Success,
        title: t.quitAppSuccessTitle(app.name),
      });
      return true;
    }
    await showToast({
      style: Toast.Style.Failure,
      title: t.noRunningAppsTitle,
    });
    return false;
  } catch (err) {
    await showFailureToast(err, { title: t.errorTitle });
    return false;
  }
}

/**
 * Gracefully terminates all running `.app` items in a folder (excluding Finder and Raycast).
 */
export async function quitAllAppsInFolder(
  items: AppItem[],
  folderName: string,
): Promise<number> {
  const appTargets = items.filter(
    (item) => getItemType(item) === "app" && !isProtectedBundle(item.path),
  );

  if (appTargets.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: t.noRunningAppsTitle,
    });
    return 0;
  }

  const targetPaths = Array.from(
    new Set(
      appTargets.flatMap((item) => [item.path, getCanonicalPath(item.path)]),
    ),
  );

  const jxaScript = `
ObjC.import("AppKit");
function run(argv) {
  const targets = new Set(JSON.parse(argv[0]));
  const running = $.NSWorkspace.sharedWorkspace.runningApplications;
  let quitCount = 0;
  for (let i = 0; i < running.count; i++) {
    const app = running.objectAtIndex(i);
    if (app.terminated) continue;
    const url = app.bundleURL;
    if (!url || url.isNil()) continue;
    const p = ObjC.unwrap(url.path);
    if (!p) continue;
    const resolved = ObjC.unwrap($(p).stringByResolvingSymlinksInPath);
    if (targets.has(p) || (resolved && targets.has(resolved))) {
      if (app.terminate) {
        quitCount += 1;
      }
    }
  }
  return String(quitCount);
}
`;

  try {
    const rawCount = await runAppleScript(
      jxaScript,
      [JSON.stringify(targetPaths)],
      { language: "JavaScript" },
    );
    const quitCount = parseInt(rawCount, 10) || 0;

    if (quitCount === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: t.noRunningAppsTitle,
      });
      return 0;
    }

    invalidateRunningAppsCache();
    await showToast({
      style: Toast.Style.Success,
      title: t.quitAllSuccessTitle,
      message: t.quitAllSuccessMessage(quitCount, folderName),
    });
    return quitCount;
  } catch (err) {
    await showFailureToast(err, { title: t.errorTitle });
    return 0;
  }
}
