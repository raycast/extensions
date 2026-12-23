import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Cache, getApplications, getPreferenceValues, open } from "@raycast/api";
import { WEB_APP_URL } from "./config";

const APP_CACHE_KEY = "little-monk-mac-installed.v2";
const APP_CACHE_TTL_MS = 2 * 60 * 1000;
const MAC_BUNDLE_ID = "com.creativesparks.Practice";

const cache = new Cache();

export type LittleMonkDestination =
  | { kind: "today" }
  | { kind: "new-task" }
  | { kind: "task"; id: string }
  | { kind: "session"; id: string; taskId?: string }
  | { kind: "park" }
  | { kind: "start-next" }
  | { kind: "close-day" }
  | { kind: "insights" }
  | { kind: "capture" }
  | { kind: "saved-capture"; id: string };

export function appDeepLink(dest: LittleMonkDestination): string {
  switch (dest.kind) {
    case "today":
    case "close-day":
    case "insights":
      return "littlemonk://today";
    case "new-task":
      return "littlemonk://new-task";
    case "task":
      return `littlemonk://task/${dest.id}`;
    case "session":
      return `littlemonk://session/${dest.id}`;
    case "park":
      return "littlemonk://park";
    case "start-next":
      return "littlemonk://start-next";
    case "capture":
      return "littlemonk://capture";
    case "saved-capture":
      return `littlemonk://saved-capture/${dest.id}`;
  }
}

export function webFallbackUrl(dest: LittleMonkDestination): string {
  switch (dest.kind) {
    case "today":
    case "new-task":
    case "start-next":
    case "close-day":
      return `${WEB_APP_URL}/today`;
    case "task":
      return `${WEB_APP_URL}/tasks/${dest.id}`;
    case "session":
      return dest.taskId ? `${WEB_APP_URL}/tasks/${dest.taskId}` : `${WEB_APP_URL}/today`;
    case "insights":
      return `${WEB_APP_URL}/insights`;
    case "park":
    case "capture":
      return `${WEB_APP_URL}/captures`;
    case "saved-capture":
      return `${WEB_APP_URL}/captures/${dest.id}`;
  }
}

function findStandardMacAppPath(): string | null {
  const candidates = ["/Applications/Little Monk.app", join(homedir(), "Applications", "Little Monk.app")];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Resolves the installed Little Monk Mac app path or bundle ID when native opening is preferred.
 * Returns null on Windows, when the user chose the web app preference, or when the Mac app is not installed.
 */
export async function findNativeAppTarget(): Promise<string | null> {
  const { openLinksIn } = getPreferenceValues<Preferences>();
  if (openLinksIn === "web" || process.platform !== "darwin") {
    return null;
  }

  const directPath = findStandardMacAppPath();
  if (directPath) {
    return directPath;
  }

  const raw = cache.get(APP_CACHE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { target: string | null; checkedAt: number };
      if (Date.now() - parsed.checkedAt < APP_CACHE_TTL_MS) {
        return parsed.target;
      }
    } catch {
      // Ignore malformed cache entry.
    }
  }

  try {
    const apps = await getApplications();
    const match = apps.find((app) => app.bundleId === MAC_BUNDLE_ID || app.name.toLowerCase() === "little monk");
    const target = match ? match.path || MAC_BUNDLE_ID : null;
    cache.set(APP_CACHE_KEY, JSON.stringify({ target, checkedAt: Date.now() }));
    return target;
  } catch {
    return null;
  }
}

/**
 * Checks whether the native Little Monk Mac app is installed and preferred.
 */
export async function prefersNativeApp(): Promise<boolean> {
  return (await findNativeAppTarget()) !== null;
}

/**
 * Opens a Little Monk destination in the Mac app when installed (default), falling back to the web app.
 */
export async function openLittleMonk(dest: LittleMonkDestination): Promise<void> {
  const nativeTarget = await findNativeAppTarget();
  if (nativeTarget) {
    try {
      await open(appDeepLink(dest), nativeTarget);
      return;
    } catch {
      // Fall back to web app if launching the Mac app fails.
    }
  }
  await open(webFallbackUrl(dest));
}
