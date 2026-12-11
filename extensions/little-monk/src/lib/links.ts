import { Cache, getApplications, getPreferenceValues } from "@raycast/api";
import { WEB_APP_URL } from "./config";

const APP_CACHE_KEY = "little-monk-mac-installed.v1";
const APP_CACHE_TTL_MS = 10 * 60 * 1000;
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
    case "close-day":
      return "littlemonk://close-day";
    case "insights":
      return "littlemonk://insights";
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

/**
 * Checks whether the native Little Monk Mac app is installed (cached for 10 minutes).
 * Always false on Windows or when the user prefers opening links in the web app.
 */
export async function prefersNativeApp(): Promise<boolean> {
  const { openLinksIn } = getPreferenceValues<{ openLinksIn?: "auto" | "web" }>();
  if (openLinksIn === "web" || process.platform !== "darwin") {
    return false;
  }

  const raw = cache.get(APP_CACHE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { installed: boolean; checkedAt: number };
      if (Date.now() - parsed.checkedAt < APP_CACHE_TTL_MS) {
        return parsed.installed;
      }
    } catch {
      // Ignore malformed cache entry.
    }
  }

  try {
    const apps = await getApplications();
    const installed = apps.some((app) => app.bundleId === MAC_BUNDLE_ID || app.name.toLowerCase() === "little monk");
    cache.set(APP_CACHE_KEY, JSON.stringify({ installed, checkedAt: Date.now() }));
    return installed;
  } catch {
    return false;
  }
}

export function resolveDestinationUrl(dest: LittleMonkDestination, useNativeApp: boolean): string {
  return useNativeApp ? appDeepLink(dest) : webFallbackUrl(dest);
}
