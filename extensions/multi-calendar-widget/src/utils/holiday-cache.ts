import { LocalStorage } from "@raycast/api";
import { useEffect, useState } from "react";
import { CountryCode, HolidayEvent, SUPPORTED_COUNTRIES } from "./date";

export type HolidayMap = Record<string, HolidayEvent[]>;

interface CachedYear {
  updatedAt: number;
  holidays: HolidayMap;
}

interface NagerHoliday {
  date: string;
  name: string;
  localName?: string;
  global?: boolean;
  nationalHoliday?: boolean;
  holidayTypes?: string[];
  types?: string[];
}

const CACHE_MAX_AGE = 7 * 86400000;

export function supportsHolidaySync(country: CountryCode): boolean {
  return SUPPORTED_COUNTRIES.some((entry) => entry.code === country && entry.supportsNager);
}

function yearCacheKey(country: CountryCode, year: number): string {
  return `holiday-cache-v2-${country}-${year}`;
}

export function holidayYearsForWindow(start: Date, end = start): number[] {
  const safeStart = start instanceof Date && !Number.isNaN(start.getTime()) ? start : new Date();
  const safeEnd = end instanceof Date && !Number.isNaN(end.getTime()) ? end : safeStart;
  const first = safeStart.getUTCFullYear();
  const last = Math.max(first, safeEnd.getUTCFullYear());
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

export function rollingHolidayYears(): number[] {
  const currentYear = new Date().getFullYear();
  return Array.from({ length: 7 }, (_, index) => currentYear - 2 + index);
}

async function readYear(country: CountryCode, year: number): Promise<CachedYear | undefined> {
  try {
    const stored = await LocalStorage.getItem<string>(yearCacheKey(country, year));
    if (stored) {
      const cached = JSON.parse(stored) as CachedYear;
      if (
        cached &&
        typeof cached.updatedAt === "number" &&
        cached.holidays &&
        typeof cached.holidays === "object" &&
        !Array.isArray(cached.holidays)
      )
        return cached;
    }
    // Retain data written by the previous v3 implementation if the connection fails.
    const legacy = await LocalStorage.getItem<string>(`nager-holidays-${country}-${year}`);
    if (legacy) {
      const parsed = JSON.parse(legacy) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return { updatedAt: 0, holidays: parsed as HolidayMap };
      }
    }
  } catch {
    // A malformed cache should not prevent the built-in holiday calendar from loading.
  }
  return undefined;
}

async function fetchYear(country: Exclude<CountryCode, "NONE">, year: number): Promise<HolidayMap> {
  const urls = [
    `https://nagerholidays.com/api/v4/Holidays/${country}/${year}`,
    `https://date.nager.at/api/v3/PublicHolidays/${year}/${country}`,
  ];
  let items: NagerHoliday[] | undefined;
  for (const url of urls) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
      if (!response.ok || response.status === 204) continue;
      const body: unknown = await response.json();
      if (Array.isArray(body) && body.length > 0) {
        items = body;
        break;
      }
    } catch {
      // Try the legacy endpoint if the current API is unavailable.
    }
  }
  if (!items) throw new Error(`Holiday download unavailable: ${country} ${year}`);

  const holidays: HolidayMap = {};
  for (const item of items) {
    if (typeof item.date !== "string" || !item.date.startsWith(`${year}-`)) continue;
    if (item.global === false || item.nationalHoliday === false) continue;
    const types = item.holidayTypes ?? item.types;
    if (types && !types.includes("Public")) continue;
    const title = item.localName || item.name;
    if (!title) continue;
    (holidays[item.date] ??= []).push({
      title,
      isHoliday: true,
      country,
      calendar: "gregorian",
    });
  }
  return holidays;
}

export async function syncHolidayYears(
  country: CountryCode,
  years: number[],
  force = false,
): Promise<{
  holidays: HolidayMap;
  failedYears: number[];
}> {
  if (country === "NONE" || !supportsHolidaySync(country)) return { holidays: {}, failedYears: [] };
  const results = await Promise.all(
    [...new Set(years)].map(async (year) => {
      const cached = await readYear(country, year);
      if (!force && cached && Date.now() - cached.updatedAt < CACHE_MAX_AGE) {
        return { year, holidays: cached.holidays, failed: false };
      }
      try {
        const holidays = await fetchYear(country, year);
        try {
          await LocalStorage.setItem(yearCacheKey(country, year), JSON.stringify({ updatedAt: Date.now(), holidays }));
        } catch {
          // Storage quota/errors should not discard already-fetched holiday data.
        }
        return { year, holidays, failed: false };
      } catch {
        return { year, holidays: cached?.holidays ?? {}, failed: true };
      }
    }),
  );
  return {
    holidays: Object.assign({}, ...results.map((result) => result.holidays)),
    failedYears: results.filter((result) => result.failed).map((result) => result.year),
  };
}

export function useHolidaySync(country: CountryCode, enabled: boolean, years: number[], waitForRefresh = false) {
  const yearsKey = years.join(",");
  const requestKey = `${country}:${yearsKey}`;
  const supported = supportsHolidaySync(country);
  const [result, setResult] = useState<{ key: string; holidays: HolidayMap }>({
    key: "",
    holidays: {},
  });

  useEffect(() => {
    if (!supported) return;
    let active = true;
    const requestedYears = yearsKey
      .split(",")
      .filter(Boolean)
      .map(Number)
      .filter((year) => Number.isFinite(year) && year > 0);
    if (requestedYears.length === 0) return;
    // Render stored holidays first, then refresh older data in the background.
    async function load() {
      const cached = await Promise.all(requestedYears.map((year) => readYear(country, year)));
      const now = Date.now();
      const allFresh = cached.every((entry) => entry !== undefined && now - entry.updatedAt < CACHE_MAX_AGE);
      if (active && (!enabled || !waitForRefresh || allFresh)) {
        const merged: HolidayMap = Object.assign({}, ...cached.map((entry) => entry?.holidays ?? {}));
        setResult({
          key: requestKey,
          holidays: Object.keys(merged).length > 0 ? merged : EMPTY_HOLIDAYS,
        });
      }
      if (!enabled) return;
      const refreshed = await syncHolidayYears(country, requestedYears);
      if (active) {
        setResult({
          key: requestKey,
          holidays: Object.keys(refreshed.holidays).length > 0 ? refreshed.holidays : EMPTY_HOLIDAYS,
        });
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [country, requestKey, enabled, supported, yearsKey, waitForRefresh]);

  return {
    holidays: supported && result.key === requestKey ? result.holidays : EMPTY_HOLIDAYS,
    isLoading: supported && result.key !== requestKey,
  };
}

const EMPTY_HOLIDAYS: HolidayMap = {};
