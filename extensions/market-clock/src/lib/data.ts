import { isMarketsFile, isHolidaysFile } from "./validation";
import { Cache, LocalStorage, getPreferenceValues } from "@raycast/api";
import { usePromise, useLocalStorage } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import bundledHolidays from "../../data/holidays.json";
import bundledMarkets from "../../data/markets.json";
import { MarketEntry, marketsById, toEntries } from "./markets";
import { scheduleLoader } from "./refresh";
import { HourFormat } from "./time";
import { HolidaysFile, MarketsFile } from "./types";

/** Market definitions and holidays are read from the repository's main branch. */
const DATA_URL = "https://raw.githubusercontent.com/akshykhade/market-clock/refs/heads/main/data";

export const DEFAULT_FAVORITES = ["NSE", "BSE", "NYSE", "NASDAQ", "LSE"];

interface Preferences {
  hourFormat: HourFormat;
}

export function usePreferences(): Preferences {
  return getPreferenceValues<Preferences>();
}

async function download(file: string): Promise<unknown> {
  const response = await fetch(`${DATA_URL}/${file}.json`, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

const cache = new Cache({ namespace: "schedules" });
const loadMarkets = scheduleLoader(cache, "markets", bundledMarkets as MarketsFile, isMarketsFile, () =>
  download("markets"),
);
const loadHolidays = scheduleLoader(cache, "holidays", bundledHolidays as HolidaysFile, isHolidaysFile, () =>
  download("holidays"),
);

/** Cached schedules, refreshed from GitHub when due (or now, when `force`). */
export async function loadSchedules(force = false) {
  const [markets, holidays] = await Promise.all([loadMarkets(force), loadHolidays(force)]);
  return { markets: markets.markets, calendars: holidays.calendars };
}

export function useMarketData() {
  const [revision, setRevision] = useState(0);
  const { data, isLoading } = usePromise((r: number) => loadSchedules(r > 0), [revision]);
  return {
    markets: data?.markets ?? (bundledMarkets as MarketsFile).markets,
    calendars: data?.calendars ?? (bundledHolidays as HolidaysFile).calendars,
    isLoading,
    revalidate: () => setRevision((n) => n + 1),
  };
}

const FAVORITES_KEY = "watchlist";

/** Favorite ids outside React, for background commands. */
export async function readFavorites(): Promise<string[]> {
  try {
    const raw = await LocalStorage.getItem<string>(FAVORITES_KEY);
    const value: unknown = raw ? JSON.parse(raw) : undefined;
    return Array.isArray(value) && value.every((id) => typeof id === "string") ? value : DEFAULT_FAVORITES;
  } catch {
    return DEFAULT_FAVORITES;
  }
}

/** Favorite market ids, in the order they were added. Stored under "watchlist", its original name. */
export function useFavorites() {
  const { value, setValue, isLoading } = useLocalStorage<string[]>(FAVORITES_KEY, DEFAULT_FAVORITES);
  const ids = value ?? DEFAULT_FAVORITES;

  return {
    ids,
    isLoading,
    has: (id: string) => ids.includes(id),
    toggle: (id: string) => setValue(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]),
  };
}

/** Current time, refreshed every `intervalMs`, aligned to the wall clock. */
export function useNow(intervalMs = 15000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** The time rounded down to the minute: keeps memoised SVGs stable between ticks. */
export function useMinute(now: Date): Date {
  const minute = Math.floor(now.getTime() / 60000);
  return useMemo(() => new Date(minute * 60000), [minute]);
}

/** Favorite markets with their status, recomputed once a minute. */
export function useFavoriteEntries() {
  const { markets, calendars, isLoading } = useMarketData();
  const favorites = useFavorites();
  const now = useMinute(useNow(30000));
  const entries: MarketEntry[] = useMemo(
    () => toEntries(marketsById(favorites.ids, markets), calendars, now),
    [favorites.ids, markets, calendars, now],
  );
  return { entries, now, isLoading: isLoading || favorites.isLoading };
}
