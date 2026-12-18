import { LocalStorage } from "@raycast/api";
import type { CityData } from "city-timezones";
import getUnicodeFlagIcon from "country-flag-icons/unicode";

// Shared by the World Clock command and the root-search widget. Both run in the
// same extension, so they read and write the same LocalStorage list.

export const CITIES_KEY = "cities";

export type TimeFormat = "12h" | "24h";

export const dateFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
export const dayOfWeekFormatter = new Intl.DateTimeFormat("en-US", { weekday: "long" });
export const shortDayFormatter = new Intl.DateTimeFormat("en-US", { weekday: "short" });

export function makeTimeFormatter(format: TimeFormat | undefined) {
  return new Intl.DateTimeFormat(format === "24h" ? "en-GB" : "en-US", {
    hour: format === "24h" ? "2-digit" : "numeric",
    minute: "2-digit",
    hourCycle: format === "24h" ? "h23" : "h12",
  });
}

/** Short time for tight spaces such as a dial: "16:12" or "4:12p". */
export function compactTime(wall: Date, format: TimeFormat | undefined) {
  const h = wall.getHours();
  const m = String(wall.getMinutes()).padStart(2, "0");
  if (format === "24h") return `${String(h).padStart(2, "0")}:${m}`;
  return `${h % 12 || 12}:${m}${h < 12 ? "a" : "p"}`;
}

/** A Date whose local fields show the wall-clock time in `timeZone`. */
export function wallClock(at: Date, timeZone: string) {
  return new Date(at.toLocaleString("en-US", { timeZone }));
}

export function getIconForTime(date: Date) {
  const h = date.getHours();
  if (h >= 6 && h < 10) return "icon-morning.png";
  if (h >= 10 && h < 18) return "icon-day.png";
  if (h >= 18) return "icon-evening.png";
  return "icon-night.png";
}

/** "Today", "Tomorrow", "Yesterday" relative to local time, else the short weekday. */
export function relativeDay(cityWall: Date, localWall: Date) {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((day(cityWall) - day(localWall)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return shortDayFormatter.format(cityWall);
}

/** Offset from local time, such as "+7h" or "−3:30". Empty when equal. */
export function offsetFromLocal(cityWall: Date, localWall: Date) {
  const mins = Math.round((cityWall.getTime() - localWall.getTime()) / 60_000);
  if (mins === 0) return "";
  const sign = mins > 0 ? "+" : "−";
  const abs = Math.abs(mins);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m ? `${sign}${h}:${String(m).padStart(2, "0")}` : `${sign}${h}h`;
}

export function flagFor(city: CityData) {
  try {
    return city.iso2 ? getUnicodeFlagIcon(city.iso2) : "";
  } catch {
    return "";
  }
}

/** The system time zone, such as "America/New_York". Follows the Mac as you travel. */
export function localTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** "America/New_York" → "New York", for a local time zone that matches none of the cities. */
export function timeZoneLabel(timeZone: string) {
  return (timeZone.split("/").pop() ?? timeZone).replace(/_/g, " ");
}

/**
 * The saved city that shows the same time as local time, so it can stand in for "Local" instead
 * of appearing twice: first one in the same time zone, else first one with the same current time.
 */
export function findLocalCity(cities: CityData[], now: Date): CityData | undefined {
  const tz = localTimeZone();
  const sameZone = cities.find((c) => c.timezone === tz);
  if (sameZone) return sameZone;
  const localWall = wallClock(now, tz).getTime();
  return cities.find((c) => wallClock(now, c.timezone).getTime() === localWall);
}

export function cityKey(c: CityData) {
  return `${c.city}-${c.timezone}`;
}

export function sortCitiesByTimeZone(cities: CityData[]) {
  const now = new Date();
  return [...cities].sort((a, b) => wallClock(now, a.timezone).getTime() - wallClock(now, b.timezone).getTime());
}

export async function loadCities(): Promise<CityData[]> {
  const raw = await LocalStorage.getItem(CITIES_KEY);
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Keep only well-formed entries with a time zone the system knows.
    return parsed.filter((c): c is CityData => {
      if (!c || typeof c.city !== "string" || typeof c.timezone !== "string") return false;
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: c.timezone });
        return true;
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
}

export async function saveCities(cities: CityData[]) {
  await LocalStorage.setItem(CITIES_KEY, JSON.stringify(cities));
}
