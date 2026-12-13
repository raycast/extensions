import { getPreferenceValues } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { computeScheduleSnapshot } from "./prayer-times";
import { parseSettings, resolveLocation } from "./preferences";
import { getRaycastCacheAdapter } from "./theme";
import type { PrayerScheduleSnapshot, PrayerSettings, RawExtensionPreferences, ResolvedLocation } from "./types";

const MAX_TIMEOUT_MS = 6 * 60 * 60 * 1000;

export type ScheduleState =
  | {
      status: "ok";
      settings: PrayerSettings;
      location: ResolvedLocation;
      snapshot: PrayerScheduleSnapshot;
    }
  | {
      status: "no-location";
      settings: PrayerSettings;
    }
  | {
      status: "invalid-coordinates";
      settings: PrayerSettings;
    }
  | {
      status: "error";
      settings: PrayerSettings;
      message: string;
    };

export type RefreshMode = "transition" | "minute";

function computeStateNow(now: Date): ScheduleState {
  const rawPrefs = getPreferenceValues<RawExtensionPreferences>();
  const settings = parseSettings(rawPrefs);
  const locationResult = resolveLocation(rawPrefs, settings.language);

  if (locationResult.status !== "ok") {
    return { status: locationResult.status, settings };
  }

  try {
    const cache = getRaycastCacheAdapter();
    const snapshot = computeScheduleSnapshot(now, locationResult.location, settings, cache);
    return {
      status: "ok",
      settings,
      location: locationResult.location,
      snapshot,
    };
  } catch (err) {
    return {
      status: "error",
      settings,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

function getNextRefreshDelayMs(state: ScheduleState, mode: RefreshMode): number | null {
  if (state.status !== "ok") {
    return null;
  }

  const nowMs = Date.now();
  const candidates: number[] = [];

  if (state.snapshot.nextPrayer) {
    // Recompute shortly after the next prayer boundary so zero-crossing rolls over cleanly.
    candidates.push(state.snapshot.nextPrayer.time.getTime() - nowMs + 100);
  }

  // Also roll over at sunrise/maghrib if upcoming today (relevant for Prayer Progress daylight gauge).
  const sunriseMs = state.snapshot.today.times.sunrise?.getTime();
  if (sunriseMs && sunriseMs > nowMs) {
    candidates.push(sunriseMs - nowMs + 100);
  }

  if (mode === "minute") {
    const msIntoMinute = nowMs % 60_000;
    const msToNextMinute = 60_000 - msIntoMinute + 50;
    candidates.push(msToNextMinute);
  }

  if (candidates.length === 0) {
    return 60_000;
  }

  const soonest = Math.min(...candidates);
  return Math.min(Math.max(soonest, 250), MAX_TIMEOUT_MS);
}

export function usePrayerSchedule(mode: RefreshMode): { state: ScheduleState; retry: () => void } {
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<ScheduleState>(() => computeStateNow(new Date()));

  const retry = useCallback(() => {
    setState(computeStateNow(new Date()));
    setTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const delayMs = getNextRefreshDelayMs(state, mode);
    if (delayMs === null) {
      return;
    }

    const timer = setTimeout(() => {
      setState(computeStateNow(new Date()));
      setTick((prev) => prev + 1);
    }, delayMs);

    return () => {
      clearTimeout(timer);
    };
  }, [state, mode, tick]);

  return { state, retry };
}
