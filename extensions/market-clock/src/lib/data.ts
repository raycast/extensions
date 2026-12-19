import { isMarketsFile, isHolidaysFile } from "./validation";
import { getPreferenceValues } from "@raycast/api";
import { useFetch, useLocalStorage } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import bundledHolidays from "../../data/holidays.json";
import bundledMarkets from "../../data/markets.json";
import { MarketEntry, marketsById, toEntries, selectDataVersion } from "./markets";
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

async function parseJson<T>(response: Response, guard: (value: unknown) => value is T): Promise<T> {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const json: unknown = await response.json();
  if (!guard(json)) throw new Error("Unexpected data format");
  return json;
}

const BUNDLED_MARKETS = bundledMarkets as MarketsFile;
const BUNDLED_HOLIDAYS = bundledHolidays as HolidaysFile;

// Defined once, so the fetch options keep the same identity between renders and a re-render
// (such as typing in the search bar) never starts a new download.
const parseMarkets = (response: Response) => parseJson(response, isMarketsFile);
const parseHolidays = (response: Response) => parseJson(response, isHolidaysFile);
const ignoreError = () => undefined; // stay quiet and keep the cached or bundled data
const MARKETS_OPTIONS = {
  parseResponse: parseMarkets,
  initialData: BUNDLED_MARKETS,
  keepPreviousData: true,
  onError: ignoreError,
};
const HOLIDAYS_OPTIONS = {
  parseResponse: parseHolidays,
  initialData: BUNDLED_HOLIDAYS,
  keepPreviousData: true,
  onError: ignoreError,
};

/**
 * Loads data/markets.json and data/holidays.json from GitHub. Results are cached on disk, and the copy
 * bundled with the extension is used until the first download succeeds, when offline, or whenever the
 * downloaded data is empty.
 */
export function useMarketData() {
  const markets = useFetch<MarketsFile, MarketsFile>(`${DATA_URL}/markets.json`, MARKETS_OPTIONS);
  const holidays = useFetch<HolidaysFile, HolidaysFile>(`${DATA_URL}/holidays.json`, HOLIDAYS_OPTIONS);

  // The default feed (including a cached response) can lag behind the installed bundle.
  const marketFile = useMemo(
    () => selectDataVersion(isMarketsFile(markets.data) ? markets.data : undefined, BUNDLED_MARKETS),
    [markets.data],
  );
  const holidayFile = useMemo(
    () => selectDataVersion(isHolidaysFile(holidays.data) ? holidays.data : undefined, BUNDLED_HOLIDAYS),
    [holidays.data],
  );

  return {
    markets: marketFile.markets,
    calendars: holidayFile.calendars,
    isLoading: markets.isLoading || holidays.isLoading,
    error: markets.error ?? holidays.error,
    revalidate: () => {
      markets.revalidate();
      holidays.revalidate();
    },
  };
}

/** Favorite market ids, in the order they were added. Stored under "watchlist", its original name. */
export function useFavorites() {
  const { value, setValue, isLoading } = useLocalStorage<string[]>("watchlist", DEFAULT_FAVORITES);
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
