import { Cache, Color, Icon, type Image } from "@raycast/api";
import type { MoonPhaseId } from "./hijri";
import type { CacheAdapter, PrayerKey, PrayerRowState } from "./types";

/**
 * Adaptive warm amber accent:
 * - Dark mode matches DESIGN-GUIDE.md (#E8B45A)
 * - Light mode uses deep amber (#B87A14) for crisp contrast on light surfaces
 */
export const ACCENT_COLOR: Color.Dynamic = {
  light: "#B87A14",
  dark: "#E8B45A",
};

const PRAYER_SVG_PATH: Record<PrayerKey, string> = {
  fajr: "icons/fajr.svg",
  sunrise: "icons/sunrise.svg",
  dhuhr: "icons/dhuhr.svg",
  asr: "icons/asr.svg",
  maghrib: "icons/maghrib.svg",
  isha: "icons/isha.svg",
};

/**
 * State is carried by icon shape and tint together (DESIGN-GUIDE.md §6):
 * - passed: checkmark in secondary grey
 * - next: prayer icon in amber accent
 * - upcoming: prayer icon in primary text color
 */
export function getPrayerIcon(key: PrayerKey, state: PrayerRowState): Image.ImageLike {
  if (state === "passed") {
    return { source: Icon.Checkmark, tintColor: Color.SecondaryText };
  }
  return {
    source: PRAYER_SVG_PATH[key],
    tintColor: state === "next" ? ACCENT_COLOR : Color.PrimaryText,
  };
}

/**
 * Icon rendered inside a `Widget.Gauges` ring.
 */
export function getGaugePrayerIcon(key: PrayerKey): Image.ImageLike {
  return {
    source: PRAYER_SVG_PATH[key],
    tintColor: Color.PrimaryText,
  };
}

/**
 * Lunar phase SVG icon rendered inside the Hijri Moon gauge ring.
 */
export function getMoonPhaseIcon(phase: MoonPhaseId): Image.ImageLike {
  return {
    source: `icons/moon/${phase}.svg`,
    tintColor: Color.PrimaryText,
  };
}

let sharedCache: Cache | null = null;

export function getRaycastCacheAdapter(): CacheAdapter {
  if (!sharedCache) {
    sharedCache = new Cache({ namespace: "prayer-times-v1" });
  }
  const cache = sharedCache;
  return {
    get: (key: string) => cache.get(key),
    set: (key: string, value: string) => cache.set(key, value),
  };
}
