import { getPrayerName, getStrings } from "./i18n";
import { stripBidiControls } from "./rtl";
import {
  ALL_PRAYER_KEYS,
  type ArabicNumerals,
  type DayPrayerTimes,
  type Language,
  type PrayerSettings,
  type TimeFormat,
} from "./types";

const ARABIC_INDIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

export function localizeDigits(text: string, language: Language, arabicNumerals: ArabicNumerals): string {
  if (language !== "ar" || arabicNumerals !== "arab") {
    return text;
  }
  return text.replace(/[0-9]/g, (digit) => ARABIC_INDIC_DIGITS[Number(digit)] ?? digit);
}

/**
 * Formats a prayer clock time (`h:mm AM/PM` or `HH:mm`). Returns `"--"` if the time is null.
 */
export function formatClockTime(
  date: Date | null,
  settings: Pick<PrayerSettings, "timeFormat" | "language" | "arabicNumerals">,
): string {
  if (!date || Number.isNaN(date.getTime())) {
    return "--";
  }

  const hours24 = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, "0");

  if (settings.timeFormat === "24h") {
    const formatted = `${String(hours24).padStart(2, "0")}:${minutes}`;
    return localizeDigits(formatted, settings.language, settings.arabicNumerals);
  }

  const isPm = hours24 >= 12;
  const hours12 = hours24 % 12 || 12;
  const suffix = settings.language === "ar" ? (isPm ? "م" : "ص") : isPm ? "PM" : "AM";
  const formatted = `${hours12}:${minutes} ${suffix}`;
  return localizeDigits(formatted, settings.language, settings.arabicNumerals);
}

/**
 * Formats a remaining duration without seconds and never outputting "0m".
 * - `style: "relative"` -> "in 42m", "in 1h 19m", "بعد 1 س 19 د"
 * - `style: "gauge"`    -> "42m", "1h 19m", "1 س 19 د"
 */
export function formatRelativeDuration(
  remainingMs: number,
  settings: Pick<PrayerSettings, "language" | "arabicNumerals">,
  style: "relative" | "gauge" = "relative",
): string {
  const totalMinutes = Math.max(1, Math.ceil(Math.max(0, remainingMs) / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  let body: string;
  if (settings.language === "ar") {
    if (hours > 0 && minutes > 0) {
      body = `${hours} س ${minutes} د`;
    } else if (hours > 0) {
      body = `${hours} س`;
    } else {
      body = `${minutes} د`;
    }
    const result = style === "relative" ? `بعد ${body}` : body;
    return localizeDigits(result, settings.language, settings.arabicNumerals);
  }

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
 * Formats an elapsed duration since the previous prayer for gauges (no seconds, never "0m").
 * Uses `floor` so elapsed + remaining (which uses `ceil`) cleanly sum to the interval length.
 * Under 1 minute shows `"< 1m"` in English and `"أقل من د"` in Arabic (avoiding BiDi bracket mirroring).
 */
export function formatElapsedDuration(
  elapsedMs: number,
  settings: Pick<PrayerSettings, "language" | "arabicNumerals">,
): string {
  const safeMs = Math.max(0, elapsedMs);
  if (safeMs < 60_000) {
    return settings.language === "ar" ? "أقل من د" : "< 1m";
  }

  const totalMinutes = Math.floor(safeMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (settings.language === "ar") {
    let body: string;
    if (hours > 0 && minutes > 0) {
      body = `${hours} س ${minutes} د`;
    } else if (hours > 0) {
      body = `${hours} س`;
    } else {
      body = `${minutes} د`;
    }
    return localizeDigits(body, settings.language, settings.arabicNumerals);
  }

  if (hours > 0 && minutes > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (hours > 0) {
    return `${hours}h`;
  }
  return `${minutes}m`;
}

/**
 * Formats the Next Prayer widget subtitle, e.g.:
 * - "11:47 AM"
 * - "11:47 AM · Riyadh"
 * - "Tomorrow, 5:06 AM"
 * - "Tomorrow, 5:06 AM · Riyadh"
 */
export function formatNextPrayerSubtitle(
  time: Date,
  isTomorrow: boolean,
  locationName: string | undefined,
  settings: Pick<PrayerSettings, "timeFormat" | "language" | "arabicNumerals">,
): string {
  const clock = formatClockTime(time, settings);
  const strings = getStrings(settings.language);
  const separator = settings.language === "ar" ? "، " : ", ";
  const base = isTomorrow ? `${strings.tomorrowPrefix}${separator}${clock}` : clock;
  const trimmedLocation = locationName?.trim();
  if (trimmedLocation) {
    return `${base} · ${trimmedLocation}`;
  }
  return base;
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
  const headerParts = [locationName, hijriDate ? stripBidiControls(hijriDate) : undefined].filter(Boolean);
  const lines: string[] = [];
  if (headerParts.length > 0) {
    lines.push(headerParts.join(" · "));
  }
  for (const key of ALL_PRAYER_KEYS) {
    const name = getPrayerName(key, settings.language, {
      date: day.date,
      fridayJumah: settings.fridayJumah,
    });
    const timeStr = formatClockTime(day.times[key], settings);
    lines.push(`${name}: ${timeStr}`);
  }
  return lines.join("\n");
}

export function formatTimeFormatHint(timeFormat: TimeFormat): string {
  return timeFormat === "24h" ? "24h" : "12h";
}
