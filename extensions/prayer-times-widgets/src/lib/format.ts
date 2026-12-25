import {
  ALL_PRAYER_KEYS,
  type CalculationMethodId,
  type DayPrayerTimes,
  type PrayerKey,
  type PrayerSettings,
} from "./types";

const PRAYER_NAMES: Record<PrayerKey, string> = {
  fajr: "Fajr",
  sunrise: "Sunrise",
  dhuhr: "Dhuhr",
  asr: "Asr",
  maghrib: "Maghrib",
  isha: "Isha",
};

const METHOD_NAMES: Record<CalculationMethodId, string> = {
  UmmAlQura: "Umm al-Qura",
  MuslimWorldLeague: "Muslim World League",
  Egyptian: "Egyptian Authority",
  Karachi: "Karachi",
  NorthAmerica: "ISNA (North America)",
  Dubai: "Dubai",
  Qatar: "Qatar",
  Kuwait: "Kuwait",
  Singapore: "Singapore",
  Turkey: "Turkey (Diyanet)",
  Tehran: "Tehran",
  MoonsightingCommittee: "Moonsighting Committee",
};

export function getPrayerName(key: PrayerKey, options?: { date?: Date; fridayJumah?: boolean }): string {
  const isFriday = options?.date ? options.date.getDay() === 5 : false;
  if (key === "dhuhr" && options?.fridayJumah && isFriday) {
    return "Jumu'ah";
  }
  return PRAYER_NAMES[key];
}

export function getMethodDisplayName(method: CalculationMethodId): string {
  return METHOD_NAMES[method];
}

/**
 * Formats a prayer clock time (`h:mm AM/PM` or `HH:mm`). Returns `"--"` if the time is null.
 */
export function formatClockTime(date: Date | null, settings: Pick<PrayerSettings, "timeFormat">): string {
  if (!date || Number.isNaN(date.getTime())) {
    return "--";
  }

  const hours24 = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, "0");

  if (settings.timeFormat === "24h") {
    return `${String(hours24).padStart(2, "0")}:${minutes}`;
  }

  const isPm = hours24 >= 12;
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${minutes} ${isPm ? "PM" : "AM"}`;
}

/**
 * Formats a remaining duration without seconds and never outputting `"0m"`.
 * - `style: "relative"` -> `"in 42m"`, `"in 1h 19m"`
 * - `style: "gauge"`    -> `"42m"`, `"1h 19m"`
 */
export function formatRelativeDuration(remainingMs: number, style: "relative" | "gauge" = "relative"): string {
  const totalMinutes = Math.max(1, Math.ceil(Math.max(0, remainingMs) / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  let body: string;
  if (hours > 0 && minutes > 0) {
    body = `${hours}h ${minutes}m`;
  } else if (hours > 0) {
    body = `${hours}h`;
  } else {
    body = `${minutes}m`;
  }

  return style === "relative" ? `in ${body}` : body;
}

/**
 * Formats an elapsed duration since the previous prayer for gauges (no seconds, never `"0m"`).
 * Uses `floor` so elapsed + remaining (which uses `ceil`) cleanly sum to the interval length.
 */
export function formatElapsedDuration(elapsedMs: number): string {
  const safeMs = Math.max(0, elapsedMs);
  if (safeMs < 60_000) {
    return "< 1m";
  }

  const totalMinutes = Math.floor(safeMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0 && minutes > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (hours > 0) {
    return `${hours}h`;
  }
  return `${minutes}m`;
}

/**
 * Formats the Next Prayer widget subtitle, e.g. `"11:47 AM · Riyadh"` or `"Tomorrow, 5:06 AM · Riyadh"`.
 */
export function formatNextPrayerSubtitle(
  time: Date,
  isTomorrow: boolean,
  locationName: string | undefined,
  settings: Pick<PrayerSettings, "timeFormat">,
): string {
  const clock = formatClockTime(time, settings);
  const base = isTomorrow ? `Tomorrow, ${clock}` : clock;
  const trimmedLocation = locationName?.trim();
  return trimmedLocation ? `${base} · ${trimmedLocation}` : base;
}

/**
 * Formats a full day's schedule as plain text for copying to clipboard.
 */
export function formatDayScheduleText(
  day: DayPrayerTimes,
  locationName: string | undefined,
  hijriDate: string | undefined,
  settings: PrayerSettings,
): string {
  const headerParts = [locationName, hijriDate].filter(Boolean);
  const lines: string[] = [];
  if (headerParts.length > 0) {
    lines.push(headerParts.join(" · "));
  }
  for (const key of ALL_PRAYER_KEYS) {
    const name = getPrayerName(key, {
      date: day.date,
      fridayJumah: settings.fridayJumah,
    });
    const timeStr = formatClockTime(day.times[key], settings);
    lines.push(`${name}: ${timeStr}`);
  }
  return lines.join("\n");
}
