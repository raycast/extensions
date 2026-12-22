import { Cache, getPreferenceValues, open, showHUD, showToast, Toast } from "@raycast/api";
import { executeTile } from "swift:../swift";

const SNAPSHOTS_KEY = "snapshots-v2";
const SNAPSHOT_TTL = 12 * 60 * 60 * 1000;
const cache = new Cache();

interface Snapshot {
  savedAt: number;
  ids: string[];
  windows: unknown[];
  tiled: unknown[];
}

interface RunResult {
  trusted: boolean;
  hud: string;
  logDetail?: string | null;
  cacheKey?: string | null;
  newSnapshot?: Snapshot | null;
  removeCacheKey?: string | null;
}

function loadSnapshots(nowMs: number): Record<string, Snapshot> {
  try {
    const parsed = JSON.parse(cache.get(SNAPSHOTS_KEY) || "{}") as Record<string, Snapshot>;
    const active: Record<string, Snapshot> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && nowMs - v.savedAt < SNAPSHOT_TTL) active[k] = v;
    }
    return active;
  } catch {
    return {};
  }
}

export async function runTile(scope: "app" | "all") {
  const prefs = getPreferenceValues<Preferences>();
  const split = (s?: string) =>
    (s || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  const nowMs = Date.now();
  const snapshots = loadSnapshots(nowMs);

  try {
    const res = (await executeTile({
      scope,
      appNames: split(prefs.appName),
      excluded: split(prefs.excludeApps).map((s) => s.toLowerCase()),
      gap: Math.max(0, Number.parseInt(prefs.gap || "0", 10) || 0),
      snapshots,
      nowMs,
    })) as RunResult;

    if (!res.trusted) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Accessibility permission required",
        message: "System Settings → Privacy & Security → Accessibility → enable Raycast",
        primaryAction: {
          title: "Open Accessibility Settings",
          onAction: () => open("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"),
        },
      });
      return;
    }

    if (res.logDetail) console.log(res.logDetail);
    if (res.removeCacheKey) delete snapshots[res.removeCacheKey];
    if (res.cacheKey && res.newSnapshot) snapshots[res.cacheKey] = res.newSnapshot;
    cache.set(SNAPSHOTS_KEY, JSON.stringify(snapshots));
    await showHUD(res.hud);
  } catch (error) {
    await showHUD(`Failed to tile windows: ${error instanceof Error ? error.message : String(error)}`);
  }
}
