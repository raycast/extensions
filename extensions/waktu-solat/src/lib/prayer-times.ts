import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { addDays, differenceInMilliseconds, format, isAfter, isBefore, parse } from "date-fns";
import humanizeDuration from "humanize-duration";
import { DEFAULT_ZONE_ID, fetchResource, loadCached } from "./loaders";

const humanizer = humanizeDuration.humanizer({
  language: "shortEn",
  languages: {
    shortEn: {
      y: () => "y",
      mo: () => "mo",
      w: () => "w",
      d: () => "d",
      h: () => "hour",
      m: () => "min",
      s: () => "sec",
      ms: () => "ms",
    },
  },
});

export interface PrayerTimeItem {
  label: string;
  time: Date;
  value: string;
  different: string;
  isCurrent: boolean;
  isNext: boolean;
}

type PrayerName = "imsak" | "fajr" | "syuruk" | "dhuhr" | "asr" | "maghrib" | "isha";

export interface PrayerTime {
  hijri: string;
  date: string;
  day: string;
  imsak: string;
  fajr: string;
  syuruk: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
  // Epoch milliseconds of each prayer, used for countdowns.
  timestamps: Record<PrayerName, number>;
  items?: PrayerTimeItem[];
}

type PrayerKey = keyof PrayerTime;

// Malaysia is UTC+8 year-round, so the zone is fixed and needs no tz database.
export const MALAYSIA_OFFSET_MS = 8 * 60 * 60 * 1000;

// Local Date whose wall-clock fields equal Malaysia time at `ms`, so date-fns formatting shows Malaysia time on any computer.
function malaysiaWallClock(ms: number): Date {
  const shifted = new Date(ms + MALAYSIA_OFFSET_MS);
  return new Date(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
    shifted.getUTCHours(),
    shifted.getUTCMinutes(),
    shifted.getUTCSeconds(),
  );
}

const prayerNameMap: Map<PrayerKey, string> = new Map<PrayerKey, string>([
  ["imsak", "Imsak"],
  ["fajr", "Subuh"],
  ["syuruk", "Syuruk"],
  ["dhuhr", "Zohor"],
  ["asr", "Asar"],
  ["maghrib", "Maghrib"],
  ["isha", `Isya`],
]);

interface SolatApiData {
  prayerTime: PrayerTime[];
}

interface ApiPrayerDay {
  day: number;
  hijri: string;
  imsak: number;
  fajr: number;
  syuruk: number;
  dhuhr: number;
  asr: number;
  maghrib: number;
  isha: number;
}

interface ApiMonth {
  year: number;
  month_number: number;
  prayers: ApiPrayerDay[];
}

interface LoadOptions {
  showErrorToast?: boolean;
}

export interface PrayerStatus {
  zoneId: string;
  prayerTime?: PrayerTime;
  current?: PrayerTimeItem;
  next?: PrayerTimeItem;
  countdownDuration?: number;
  isNextTomorrow: boolean;
}

const toTime = (ts: number) => format(malaysiaWallClock(ts * 1000), "HH:mm:ss");

async function fetchSolatData(
  zoneId = DEFAULT_ZONE_ID,
  now = malaysiaWallClock(Date.now()),
  options: LoadOptions = {},
): Promise<SolatApiData | undefined> {
  console.log("Fetching prayer times for", zoneId);
  const url = `https://api.waktusolat.app/v2/solat/${encodeURIComponent(zoneId)}?year=${now.getFullYear()}&month=${now.getMonth() + 1}`;
  return fetchResource({
    url,
    errorTitle: "Unable to load prayer times",
    showErrorToast: options.showErrorToast,
    parseResponse: async (response) => {
      const data = (await response.json()) as ApiMonth;

      return {
        prayerTime: data.prayers.map((p) => ({
          hijri: p.hijri,
          date: format(new Date(data.year, data.month_number - 1, p.day), "dd-MMM-yyyy"),
          day: format(new Date(data.year, data.month_number - 1, p.day), "EEEE"),
          imsak: toTime(p.imsak),
          fajr: toTime(p.fajr),
          syuruk: toTime(p.syuruk),
          dhuhr: toTime(p.dhuhr),
          asr: toTime(p.asr),
          maghrib: toTime(p.maghrib),
          isha: toTime(p.isha),
          timestamps: {
            imsak: p.imsak * 1000,
            fajr: p.fajr * 1000,
            syuruk: p.syuruk * 1000,
            dhuhr: p.dhuhr * 1000,
            asr: p.asr * 1000,
            maghrib: p.maghrib * 1000,
            isha: p.isha * 1000,
          },
        })),
      };
    },
  });
}

async function loadSolatData(
  zoneId = DEFAULT_ZONE_ID,
  shouldRefresh = false,
  now = malaysiaWallClock(Date.now()),
  options: LoadOptions = {},
) {
  const cacheKey = `prayer-time-v3-${zoneId}-${format(now, "yyyy-MM")}`;
  return loadCached({
    key: cacheKey,
    load: () => fetchSolatData(zoneId, now, options),
    shouldRefresh,
    isValid: (data) => data.prayerTime.length > 0,
  });
}

export function getHumanDifferent(time: Date, now = new Date()) {
  return `in ${humanizer(differenceInMilliseconds(time, now), {
    round: true,
    conjunction: " and ",
    serialComma: false,
    largest: 2,
  })}`;
}

export async function loadTodaySolat(zoneId: string, shouldRefresh = false): Promise<PrayerTime | undefined> {
  const today = malaysiaWallClock(Date.now());
  return loadPrayerTimeForDate(zoneId, today, shouldRefresh);
}

async function loadPrayerTimeForDate(
  zoneId: string,
  date: Date,
  shouldRefresh = false,
  options: LoadOptions = {},
): Promise<PrayerTime | undefined> {
  const data = await loadSolatData(zoneId, shouldRefresh, date, options);
  const prayerTime = data?.prayerTime.find((item) => item.date === format(date, "dd-MMM-yyyy"));
  if (!prayerTime) return;

  const now = new Date();
  const { showImsak } = getPreferenceValues<Preferences>();
  const keys: PrayerName[] = [
    ...(showImsak ? (["imsak"] as const) : []),
    "fajr",
    "syuruk",
    "dhuhr",
    "asr",
    "maghrib",
    "isha",
  ];
  const items = keys.map((key) => {
    const ms = prayerTime.timestamps[key];
    const time = new Date(ms);

    return {
      value: format(malaysiaWallClock(ms), "hh:mm a"),
      label: prayerNameMap.get(key)!,
      different: getHumanDifferent(time),
      time,
      isCurrent: false,
      isNext: false,
    };
  });
  const { current, next } = getCurrentAndNextPrayer(items, now);

  if (current) current.isCurrent = true;
  if (next) next.isNext = true;

  return { ...prayerTime, items };
}

export function getCurrentAndNextPrayer(items: PrayerTimeItem[], now = new Date()) {
  return {
    current: items.findLast((item) => !isBefore(now, item.time)),
    next: items.find((item) => isAfter(item.time, now)),
  };
}

export async function loadStoredPrayerTime(
  options: LoadOptions = {},
  date = format(malaysiaWallClock(Date.now()), "dd-MMM-yyyy"),
): Promise<{ zoneId: string; prayerTime: PrayerTime | undefined }> {
  const zoneId = (await LocalStorage.getItem<string>("zone")) || DEFAULT_ZONE_ID;
  const today = parse(date, "dd-MMM-yyyy", malaysiaWallClock(Date.now()));
  return { zoneId, prayerTime: await loadPrayerTimeForDate(zoneId, today, false, options) };
}

export async function loadStoredPrayerStatus(options: LoadOptions = {}): Promise<PrayerStatus | undefined> {
  const zoneId = (await LocalStorage.getItem<string>("zone")) || DEFAULT_ZONE_ID;
  const now = new Date();
  const today = malaysiaWallClock(now.getTime());
  const todayPrayer = await loadPrayerTimeForDate(zoneId, today, false, options);
  const todayItems = todayPrayer?.items ?? [];
  const { current, next } = getCurrentAndNextPrayer(todayItems, now);

  if (!current && next) {
    const yesterdayPrayer = await loadPrayerTimeForDate(zoneId, addDays(today, -1), false, options);
    const previousCurrent = yesterdayPrayer?.items?.at(-1);

    return {
      zoneId,
      prayerTime: todayPrayer,
      current: previousCurrent,
      next,
      countdownDuration: previousCurrent ? next.time.getTime() - previousCurrent.time.getTime() : undefined,
      isNextTomorrow: false,
    };
  }

  if (next) {
    return {
      zoneId,
      prayerTime: todayPrayer,
      current,
      next,
      countdownDuration: current ? next.time.getTime() - current.time.getTime() : undefined,
      isNextTomorrow: false,
    };
  }

  const tomorrowPrayer = await loadPrayerTimeForDate(zoneId, addDays(today, 1), false, options);
  const tomorrowNext = tomorrowPrayer?.items?.[0];
  if (!tomorrowNext) {
    return todayPrayer ? { zoneId, prayerTime: todayPrayer, current, isNextTomorrow: false } : undefined;
  }

  return {
    zoneId,
    prayerTime: todayPrayer,
    current,
    next: tomorrowNext,
    countdownDuration: current ? tomorrowNext.time.getTime() - current.time.getTime() : undefined,
    isNextTomorrow: true,
  };
}
