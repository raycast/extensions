import { getPreferenceValues } from "@raycast/api";
import { useEffect, useState } from "react";
import { resolveHijriDisplay, type HijriDisplayInfo } from "./hijri";
import { computeDayPrayerTimes } from "./prayer-times";
import { parseSettings, resolveLocation } from "./preferences";
import { getRaycastCacheAdapter } from "./theme";
import type { PrayerSettings, RawExtensionPreferences } from "./types";

const MAX_TIMEOUT_MS = 6 * 60 * 60 * 1000;

export interface HijriWidgetState {
  settings: PrayerSettings;
  display: HijriDisplayInfo;
}

function computeHijriState(now: Date): HijriWidgetState {
  const rawPrefs = getPreferenceValues<RawExtensionPreferences>();
  const settings = parseSettings(rawPrefs);
  const locationResult = resolveLocation(rawPrefs, settings.language);

  let todayMaghrib: Date | null = null;
  if (settings.hijriDayStart === "maghrib" && locationResult.status === "ok") {
    try {
      const today = computeDayPrayerTimes(now, locationResult.location, settings, getRaycastCacheAdapter());
      todayMaghrib = today.times.maghrib;
    } catch {
      // Fall back to midnight rollover cleanly; Hijri widgets always render a date.
      todayMaghrib = null;
    }
  }

  const display = resolveHijriDisplay(now, todayMaghrib, settings);
  return { settings, display };
}

export function useHijriState(): HijriWidgetState {
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<HijriWidgetState>(() => computeHijriState(new Date()));

  useEffect(() => {
    const msUntilRollover = state.display.nextRolloverAt.getTime() - Date.now() + 250;
    const delayMs = Math.min(Math.max(msUntilRollover, 1000), MAX_TIMEOUT_MS);

    const timer = setTimeout(() => {
      setState(computeHijriState(new Date()));
      setTick((prev) => prev + 1);
    }, delayMs);

    return () => {
      clearTimeout(timer);
    };
  }, [state, tick]);

  return state;
}
