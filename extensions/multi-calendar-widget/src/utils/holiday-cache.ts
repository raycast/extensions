import { LocalStorage } from "@raycast/api";
import { useEffect, useState } from "react";
import { ADDITIONAL_HOLIDAY_COUNTRIES, CountryCode, HolidayEvent, SUPPORTED_COUNTRIES } from "./date";

export type HolidayMap = Record<string, HolidayEvent[]>;
export type HolidayProvider = "nager" | "openworkdays";

interface CachedYear {
  updatedAt: number;
  holidays: HolidayMap;
  version?: number;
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
const US_CACHE_VERSION = 1;
const US_FIXED_FEDERAL_HOLIDAYS = new Set(["01-01", "06-19", "07-04", "11-11", "12-25"]);

const ADDITIONAL_COUNTRY_SET = new Set<CountryCode>(ADDITIONAL_HOLIDAY_COUNTRIES);
const OPENWORKDAYS_ONLY = new Set<CountryCode>(["IL", "IN", "PK", "TH", "TW"]);

export function resolveHolidayProvider(country: CountryCode, preference: unknown): HolidayProvider | undefined {
  if (country === "NONE" || preference === "offline") return undefined;
  const builtInEntry = SUPPORTED_COUNTRIES.find((entry) => entry.code === country);
  const isAdditional = ADDITIONAL_COUNTRY_SET.has(country);
  if (!builtInEntry && !isAdditional) return undefined;
  const hasNager = Boolean(builtInEntry?.supportsNager) || (isAdditional && !OPENWORKDAYS_ONLY.has(country));
  if (preference === "openworkdays") return "openworkdays";
  if (preference === "nager") return hasNager ? "nager" : "openworkdays";
  return hasNager ? "nager" : "openworkdays";
}

export function getHolidayProviderLabel(provider: HolidayProvider): string {
  return provider === "nager" ? "Nager.Holidays" : "OpenWorkdays";
}

function yearCacheKey(country: CountryCode, year: number, provider: HolidayProvider): string {
  return provider === "nager" ? `holiday-cache-v2-${country}-${year}` : `holiday-cache-openworkdays-${country}-${year}`;
}

function isFreshYear(
  country: CountryCode,
  provider: HolidayProvider,
  cached: CachedYear | undefined,
): cached is CachedYear {
  return (
    cached !== undefined &&
    (country !== "US" || provider !== "nager" || cached.version === US_CACHE_VERSION) &&
    Date.now() - cached.updatedAt < CACHE_MAX_AGE
  );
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

async function readYear(
  country: CountryCode,
  year: number,
  provider: HolidayProvider,
): Promise<CachedYear | undefined> {
  try {
    const stored = await LocalStorage.getItem<string>(yearCacheKey(country, year, provider));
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
    if (provider !== "nager") return undefined;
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

function usObservedDate(date: string): string | undefined {
  const day = new Date(`${date}T00:00:00Z`);
  const weekday = day.getUTCDay();
  if (weekday !== 0 && weekday !== 6) return;
  // US federal holidays on Saturday are observed Friday, and Sunday holidays on Monday.
  day.setUTCDate(day.getUTCDate() + (weekday === 6 ? -1 : 1));
  return day.toISOString().slice(0, 10);
}

function normalizeHolidays(
  items: NagerHoliday[],
  country: Exclude<CountryCode, "NONE">,
  year: number,
  nominalDates: boolean,
): HolidayMap {
  const holidays: HolidayMap = {};
  const yearPrefix = `${year}-`;
  function addHoliday(date: string | undefined, title: string) {
    if (!date?.startsWith(yearPrefix)) return;
    const day = (holidays[date] ??= []);
    if (!day.some((event) => event.title === title)) {
      day.push({ title, isHoliday: true, country, calendar: "gregorian" });
    }
  }

  for (const item of items) {
    if (typeof item?.date !== "string" || !item.date.startsWith(yearPrefix)) continue;
    if (item.global === false || item.nationalHoliday === false) continue;
    const types = item.holidayTypes ?? item.types;
    if (types && !types.includes("Public")) continue;
    const title = item.localName || item.name;
    if (!title) continue;
    addHoliday(item.date, title);
    const monthDay = item.date.slice(yearPrefix.length);
    if (nominalDates && country === "US" && US_FIXED_FEDERAL_HOLIDAYS.has(monthDay)) {
      addHoliday(usObservedDate(item.date), title);
      if (monthDay === "01-01") {
        // A Saturday New Year's Day belongs in the preceding year's observed-day cache.
        addHoliday(usObservedDate(`${year + 1}-01-01`), title);
      }
    }
  }
  return holidays;
}

async function fetchYear(country: Exclude<CountryCode, "NONE">, year: number): Promise<HolidayMap> {
  const endpoints = [
    { url: `https://nagerholidays.com/api/v4/Holidays/${country}/${year}`, nominalDates: true },
    { url: `https://date.nager.at/api/v3/PublicHolidays/${year}/${country}`, nominalDates: false },
  ];
  for (const { url, nominalDates } of endpoints) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
      if (!response.ok || response.status === 204) continue;
      const body: unknown = await response.json();
      if (Array.isArray(body) && body.length > 0) {
        return normalizeHolidays(body, country, year, nominalDates);
      }
    } catch {
      // Try the legacy endpoint if the current API is unavailable.
    }
  }
  throw new Error(`Holiday download unavailable: ${country} ${year}`);
}

async function fetchOpenWorkdaysYear(country: Exclude<CountryCode, "NONE">, year: number): Promise<HolidayMap> {
  const url = `https://openworkdays.com/api/v1/${country.toLowerCase()}/${year}.json`;
  const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
  if (!response.ok) throw new Error(`OpenWorkdays download unavailable: ${country} ${year}`);

  const body = (await response.json()) as {
    code?: unknown;
    year?: unknown;
    scope?: unknown;
    holidays?: unknown;
  } | null;
  const scope = country === "GB" ? "England and Wales" : "national";
  if (body?.code !== country || body.year !== year || body.scope !== scope || !Array.isArray(body.holidays)) {
    throw new Error(`Unexpected OpenWorkdays calendar: ${country} ${year}`);
  }

  const items: NagerHoliday[] = [];
  for (const item of body.holidays) {
    if (typeof item?.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) continue;
    if (!item.date.startsWith(`${year}-`) || typeof item.name !== "string" || !item.name.trim()) continue;
    const date = new Date(`${item.date}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== item.date) continue;
    const name = item.estimated === true ? `${item.name.trim()} (Estimated)` : item.name.trim();
    items.push({ date: item.date, name });
  }
  if (items.length === 0) throw new Error(`OpenWorkdays returned no holidays: ${country} ${year}`);
  return normalizeHolidays(items, country, year, false);
}

export async function syncHolidayYears(
  country: CountryCode,
  years: number[],
  force = false,
  preference: unknown = "auto",
): Promise<{
  holidays: HolidayMap;
  failedYears: number[];
}> {
  const provider = resolveHolidayProvider(country, preference);
  if (country === "NONE" || !provider) return { holidays: {}, failedYears: [] };
  const results = await Promise.all(
    [...new Set(years)].map(async (year) => {
      const cached = await readYear(country, year, provider);
      if (!force && isFreshYear(country, provider, cached)) {
        return { year, holidays: cached.holidays, failed: false };
      }
      try {
        const holidays = await (provider === "nager" ? fetchYear(country, year) : fetchOpenWorkdaysYear(country, year));
        try {
          const entry: CachedYear = { updatedAt: Date.now(), holidays };
          if (country === "US" && provider === "nager") entry.version = US_CACHE_VERSION;
          await LocalStorage.setItem(yearCacheKey(country, year, provider), JSON.stringify(entry));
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

export function useHolidaySync(
  country: CountryCode,
  enabled: boolean,
  years: number[],
  waitForRefresh = false,
  preference: unknown = "auto",
) {
  const yearsKey = years.join(",");
  const provider = resolveHolidayProvider(country, preference);
  const requestKey = `${country}:${provider}:${yearsKey}`;
  const [result, setResult] = useState<{ key: string; holidays: HolidayMap }>({
    key: "",
    holidays: {},
  });

  useEffect(() => {
    if (!provider) return;
    let active = true;
    const requestedYears = yearsKey
      .split(",")
      .filter(Boolean)
      .map(Number)
      .filter((year) => Number.isFinite(year) && year > 0);
    if (requestedYears.length === 0) return;
    // Render stored holidays first, then refresh older data in the background.
    const load = async () => {
      const cached = await Promise.all(requestedYears.map((year) => readYear(country, year, provider)));
      const allFresh = cached.every((entry) => isFreshYear(country, provider, entry));
      if (active && (!enabled || !waitForRefresh || allFresh)) {
        const merged: HolidayMap = Object.assign({}, ...cached.map((entry) => entry?.holidays ?? {}));
        setResult({
          key: requestKey,
          holidays: Object.keys(merged).length > 0 ? merged : EMPTY_HOLIDAYS,
        });
      }
      if (!enabled) return;
      const refreshed = await syncHolidayYears(country, requestedYears, false, provider);
      if (active) {
        setResult({
          key: requestKey,
          holidays: Object.keys(refreshed.holidays).length > 0 ? refreshed.holidays : EMPTY_HOLIDAYS,
        });
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [country, requestKey, enabled, provider, yearsKey, waitForRefresh]);

  return {
    holidays: provider && result.key === requestKey ? result.holidays : EMPTY_HOLIDAYS,
    isLoading: provider !== undefined && result.key !== requestKey,
  };
}

const EMPTY_HOLIDAYS: HolidayMap = {};
