import {
  CalculationMethod,
  CalculationParameters,
  Coordinates,
  HighLatitudeRule,
  Madhab,
  PrayerTimes,
  SunnahTimes,
} from "adhan";
import { addCalendarDays, isRamadanDate } from "./hijri";
import {
  ALL_PRAYER_KEYS,
  OBLIGATORY_PRAYER_KEYS,
  type CacheAdapter,
  type CalculationMethodId,
  type DayPrayerTimes,
  type DaylightProgress,
  type NextPrayerInfo,
  type ObligatoryPrayerKey,
  type PrayerKey,
  type PrayerRowState,
  type PrayerScheduleSnapshot,
  type PrayerSettings,
  type ResolvedLocation,
  type TodayPrayerRow,
  type TodayWidgetOrder,
} from "./types";

const HIGH_LATITUDE_THRESHOLD = 48;

interface CachedDayPayload {
  times: Record<PrayerKey, number | null>;
  isRamadan: boolean;
  sunnah: {
    middleOfTheNight: number | null;
    lastThirdOfTheNight: number | null;
  };
}

function validDateOrNull(value: Date | undefined | null): Date | null {
  if (!value || !(value instanceof Date) || Number.isNaN(value.getTime())) {
    return null;
  }
  return value;
}

export function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function createMethodParameters(method: CalculationMethodId): CalculationParameters {
  switch (method) {
    case "UmmAlQura":
      return CalculationMethod.UmmAlQura();
    case "MuslimWorldLeague":
      return CalculationMethod.MuslimWorldLeague();
    case "Egyptian":
      return CalculationMethod.Egyptian();
    case "Karachi":
      return CalculationMethod.Karachi();
    case "NorthAmerica":
      return CalculationMethod.NorthAmerica();
    case "Dubai":
      return CalculationMethod.Dubai();
    case "Qatar":
      return CalculationMethod.Qatar();
    case "Kuwait":
      return CalculationMethod.Kuwait();
    case "Singapore":
      return CalculationMethod.Singapore();
    case "Turkey":
      return CalculationMethod.Turkey();
    case "Tehran":
      return CalculationMethod.Tehran();
    case "MoonsightingCommittee":
      return CalculationMethod.MoonsightingCommittee();
  }
}

export function buildCalculationParameters(
  date: Date,
  coordinates: Coordinates,
  settings: PrayerSettings,
): { params: CalculationParameters; isRamadan: boolean } {
  const params = createMethodParameters(settings.method);
  params.madhab = settings.asrSchool === "hanafi" ? Madhab.Hanafi : Madhab.Shafi;

  // F-04: Umm al-Qura sets Isha to 120 minutes after Maghrib during Ramadan (adhan defaults to 90 year-round).
  const isRamadan = isRamadanDate(date, settings.hijriAdjustment);
  if (settings.method === "UmmAlQura" && isRamadan) {
    params.ishaInterval = 120;
  }

  // Apply recommended high-latitude rule automatically for latitudes above 48°N / 48°S.
  if (Math.abs(coordinates.latitude) > HIGH_LATITUDE_THRESHOLD) {
    params.highLatitudeRule = HighLatitudeRule.recommended(coordinates);
  }

  // F-05: Per-prayer minute offsets.
  params.adjustments.fajr = settings.offsets.fajr;
  params.adjustments.sunrise = settings.offsets.sunrise;
  params.adjustments.dhuhr = settings.offsets.dhuhr;
  params.adjustments.asr = settings.offsets.asr;
  params.adjustments.maghrib = settings.offsets.maghrib;
  params.adjustments.isha = settings.offsets.isha;

  return { params, isRamadan };
}

function buildCacheKey(dateKey: string, location: ResolvedLocation, settings: PrayerSettings): string {
  const offsetsKey = [
    settings.offsets.fajr,
    settings.offsets.sunrise,
    settings.offsets.dhuhr,
    settings.offsets.asr,
    settings.offsets.maghrib,
    settings.offsets.isha,
  ].join(",");

  return [
    "pt-v1",
    dateKey,
    location.latitude.toFixed(4),
    location.longitude.toFixed(4),
    settings.method,
    settings.asrSchool,
    settings.hijriAdjustment,
    offsetsKey,
  ].join(":");
}

export function computeDayPrayerTimes(
  date: Date,
  location: ResolvedLocation,
  settings: PrayerSettings,
  cache?: CacheAdapter,
): DayPrayerTimes {
  const localDay = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
  const dateKey = formatLocalDateKey(localDay);
  const cacheKey = buildCacheKey(dateKey, location, settings);

  if (cache) {
    const cachedRaw = cache.get(cacheKey);
    if (cachedRaw) {
      try {
        const parsed = JSON.parse(cachedRaw) as CachedDayPayload;
        return {
          dateKey,
          date: localDay,
          isRamadan: parsed.isRamadan,
          times: {
            fajr: parsed.times.fajr !== null ? new Date(parsed.times.fajr) : null,
            sunrise: parsed.times.sunrise !== null ? new Date(parsed.times.sunrise) : null,
            dhuhr: parsed.times.dhuhr !== null ? new Date(parsed.times.dhuhr) : null,
            asr: parsed.times.asr !== null ? new Date(parsed.times.asr) : null,
            maghrib: parsed.times.maghrib !== null ? new Date(parsed.times.maghrib) : null,
            isha: parsed.times.isha !== null ? new Date(parsed.times.isha) : null,
          },
          sunnah: {
            middleOfTheNight: parsed.sunnah.middleOfTheNight !== null ? new Date(parsed.sunnah.middleOfTheNight) : null,
            lastThirdOfTheNight:
              parsed.sunnah.lastThirdOfTheNight !== null ? new Date(parsed.sunnah.lastThirdOfTheNight) : null,
          },
        };
      } catch {
        // Ignore malformed cache entries and recompute.
      }
    }
  }

  const coordinates = new Coordinates(location.latitude, location.longitude);
  const { params, isRamadan } = buildCalculationParameters(localDay, coordinates, settings);
  const prayerTimes = new PrayerTimes(coordinates, localDay, params);

  let middleOfTheNight: Date | null = null;
  let lastThirdOfTheNight: Date | null = null;
  try {
    const sunnah = new SunnahTimes(prayerTimes);
    middleOfTheNight = validDateOrNull(sunnah.middleOfTheNight);
    lastThirdOfTheNight = validDateOrNull(sunnah.lastThirdOfTheNight);
  } catch {
    // Gracefully omit Sunnah times if polar/extreme coordinates prevent calculation.
  }

  const times: Record<PrayerKey, Date | null> = {
    fajr: validDateOrNull(prayerTimes.fajr),
    sunrise: validDateOrNull(prayerTimes.sunrise),
    dhuhr: validDateOrNull(prayerTimes.dhuhr),
    asr: validDateOrNull(prayerTimes.asr),
    maghrib: validDateOrNull(prayerTimes.maghrib),
    isha: validDateOrNull(prayerTimes.isha),
  };

  if (cache) {
    const payload: CachedDayPayload = {
      isRamadan,
      times: {
        fajr: times.fajr?.getTime() ?? null,
        sunrise: times.sunrise?.getTime() ?? null,
        dhuhr: times.dhuhr?.getTime() ?? null,
        asr: times.asr?.getTime() ?? null,
        maghrib: times.maghrib?.getTime() ?? null,
        isha: times.isha?.getTime() ?? null,
      },
      sunnah: {
        middleOfTheNight: middleOfTheNight?.getTime() ?? null,
        lastThirdOfTheNight: lastThirdOfTheNight?.getTime() ?? null,
      },
    };
    cache.set(cacheKey, JSON.stringify(payload));
  }

  return {
    dateKey,
    date: localDay,
    isRamadan,
    times,
    sunnah: {
      middleOfTheNight,
      lastThirdOfTheNight,
    },
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function findNextObligatoryPrayer(
  now: Date,
  yesterday: DayPrayerTimes,
  today: DayPrayerTimes,
  tomorrow: DayPrayerTimes,
): NextPrayerInfo | null {
  const nowMs = now.getTime();

  // Build ordered timeline of obligatory prayers across yesterday's Isha, today's 5 prayers, and tomorrow's Fajr.
  const timeline: Array<{
    key: ObligatoryPrayerKey;
    time: Date;
    date: Date;
    isTomorrow: boolean;
  }> = [];

  if (yesterday.times.isha) {
    timeline.push({
      key: "isha",
      time: yesterday.times.isha,
      date: yesterday.date,
      isTomorrow: false,
    });
  }

  for (const key of OBLIGATORY_PRAYER_KEYS) {
    const time = today.times[key];
    if (time) {
      timeline.push({
        key,
        time,
        date: today.date,
        isTomorrow: false,
      });
    }
  }

  for (const key of OBLIGATORY_PRAYER_KEYS) {
    const time = tomorrow.times[key];
    if (time) {
      timeline.push({
        key,
        time,
        date: tomorrow.date,
        isTomorrow: true,
      });
      break;
    }
  }

  const nextIndex = timeline.findIndex((entry) => entry.time.getTime() > nowMs);
  if (nextIndex === -1) {
    return null;
  }

  const nextEntry = timeline[nextIndex];
  const prevEntry = nextIndex > 0 ? timeline[nextIndex - 1] : null;
  const previousPrayerKey = prevEntry ? prevEntry.key : null;
  const previousPrayerTime = prevEntry ? prevEntry.time : null;
  const previousPrayerDate = prevEntry ? prevEntry.date : null;

  const remainingMs = Math.max(0, nextEntry.time.getTime() - nowMs);
  const elapsedMs = previousPrayerTime !== null ? Math.max(0, nowMs - previousPrayerTime.getTime()) : null;
  const rawDuration = previousPrayerTime !== null ? nextEntry.time.getTime() - previousPrayerTime.getTime() : null;
  const intervalDurationMs = rawDuration !== null && rawDuration > 0 ? rawDuration : null;
  const fraction = intervalDurationMs !== null && elapsedMs !== null ? clamp01(elapsedMs / intervalDurationMs) : 0;

  return {
    key: nextEntry.key,
    time: nextEntry.time,
    date: nextEntry.date,
    isTomorrow: nextEntry.isTomorrow,
    previousPrayerKey,
    previousPrayerTime,
    previousPrayerDate,
    intervalDurationMs,
    elapsedMs,
    remainingMs,
    fraction,
  };
}

function computeDaylightProgress(now: Date, today: DayPrayerTimes): DaylightProgress | null {
  const sunrise = today.times.sunrise;
  const maghrib = today.times.maghrib;
  if (!sunrise || !maghrib) {
    return null;
  }

  const nowMs = now.getTime();
  const sunriseMs = sunrise.getTime();
  const maghribMs = maghrib.getTime();
  if (nowMs < sunriseMs || nowMs >= maghribMs || maghribMs <= sunriseMs) {
    return null;
  }

  return {
    maghribTime: maghrib,
    remainingMs: maghribMs - nowMs,
    fraction: clamp01((nowMs - sunriseMs) / (maghribMs - sunriseMs)),
  };
}

export function computeScheduleSnapshot(
  now: Date,
  location: ResolvedLocation,
  settings: PrayerSettings,
  cache?: CacheAdapter,
): PrayerScheduleSnapshot {
  const yesterday = computeDayPrayerTimes(addCalendarDays(now, -1), location, settings, cache);
  const today = computeDayPrayerTimes(now, location, settings, cache);
  const tomorrow = computeDayPrayerTimes(addCalendarDays(now, 1), location, settings, cache);

  const nextPrayer = findNextObligatoryPrayer(now, yesterday, today, tomorrow);
  const daylightProgress = computeDaylightProgress(now, today);

  return {
    now,
    yesterday,
    today,
    tomorrow,
    nextPrayer,
    daylightProgress,
  };
}

/**
 * Builds the exact 6 rows for the `Today` widget (`Widget.List`, `layout="rows"`).
 * After Isha (when the next prayer is tomorrow's Fajr), shows tomorrow's 6 prayers with Fajr highlighted as next.
 */
export function getTodayWidgetRows(snapshot: PrayerScheduleSnapshot, order: TodayWidgetOrder): TodayPrayerRow[] {
  const isTomorrowSchedule = snapshot.nextPrayer?.isTomorrow === true;
  const sourceDay = isTomorrowSchedule ? snapshot.tomorrow : snapshot.today;
  const nowMs = snapshot.now.getTime();
  const nextKey = snapshot.nextPrayer?.key ?? null;

  const chronologicalRows: TodayPrayerRow[] = ALL_PRAYER_KEYS.map((key) => {
    const time = sourceDay.times[key];
    let state: PrayerRowState = "upcoming";
    let remainingMs: number | null = null;

    if (nextKey === key) {
      state = "next";
      remainingMs = snapshot.nextPrayer?.remainingMs ?? null;
    } else if (!isTomorrowSchedule && time !== null && time.getTime() <= nowMs) {
      state = "passed";
    }

    return {
      key,
      time,
      date: sourceDay.date,
      state,
      remainingMs,
      isTomorrowSchedule,
    };
  });

  if (order === "chronological") {
    return chronologicalRows;
  }

  const nextIndex = chronologicalRows.findIndex((row) => row.state === "next");
  if (nextIndex <= 0) {
    return chronologicalRows;
  }

  return [...chronologicalRows.slice(nextIndex), ...chronologicalRows.slice(0, nextIndex)];
}
