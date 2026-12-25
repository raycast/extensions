import { LocalStorage } from "@raycast/api";
import { cityMapping, type CityData } from "city-timezones";
import getUnicodeFlagIcon from "country-flag-icons/unicode";

// Shared by the World Clock command and the root-search widget. Both run in the
// same extension, so they read and write the same LocalStorage list.

export const CITIES_KEY = "cities";
export const PRIMARY_KEY = "primary";

/** How many cities the widget shows next to local time and the primary city. */
export const WIDGET_LIMIT = 2;

/** A saved city. `inWidget` marks a widget favorite; cities saved before it existed count as favorites. */
export type SavedCity = CityData & { inWidget?: boolean };

export const isFavorite = (c: SavedCity) => c.inWidget !== false;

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

/** Part of the day at a wall-clock time, for colouring times: can you reach people there now? */
export function dayPart(wall: Date): { label: string } {
  const h = wall.getHours();
  if (h >= 9 && h < 18) return { label: "Working hours" };
  if (h >= 7 && h < 9) return { label: "Morning" };
  if (h >= 18 && h < 22) return { label: "Evening" };
  return { label: "Night" };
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
 * The saved city that stands in for local time, so it is never shown twice: the primary city if it
 * is in the local time zone, else the first saved city in it. A city in another zone that happens to
 * show the same time (Paris while in Budapest) stays a city of its own.
 */
export function resolveLocal(
  cities: SavedCity[],
  primary: SavedCity | undefined,
  tz = localTimeZone(),
): SavedCity | undefined {
  if (primary && primary.timezone === tz) return primary;
  return cities.find((c) => c.timezone === tz);
}

export type Layout = {
  /** The saved city shown as local time, if one matches. */
  local?: SavedCity;
  /** The primary city, when it is not the local one (you are travelling). */
  primary?: SavedCity;
  /** Favorites the widget shows, in list order. */
  favorites: SavedCity[];
  /** Favorites past the widget's limit, in list order. */
  overLimit: SavedCity[];
};

/** What the widget shows, left to right: local time, the primary city if away from it, then favorites. */
export function layout(cities: SavedCity[], primaryKey: string | undefined, tz = localTimeZone()): Layout {
  const primary = primaryKey ? cities.find((c) => cityKey(c) === primaryKey) : undefined;
  const local = resolveLocal(cities, primary, tz);
  const favorites = cities.filter((c) => c !== local && c !== primary && isFavorite(c));
  return {
    local,
    primary: primary && primary !== local ? primary : undefined,
    favorites: favorites.slice(0, WIDGET_LIMIT),
    overLimit: favorites.slice(WIDGET_LIMIT),
  };
}

/** The best-known city for a time zone, such as Budapest for "Europe/Budapest". */
export function suggestCityFor(tz: string): CityData | undefined {
  const label = timeZoneLabel(tz).toLowerCase();
  const inZone = cityMapping.filter((c) => c.timezone === tz);
  return inZone.find((c) => c.city.toLowerCase() === label) ?? [...inZone].sort((a, b) => b.pop - a.pop)[0];
}

export function cityKey(c: CityData) {
  return `${c.city}-${c.timezone}`;
}

export async function loadCities(): Promise<SavedCity[]> {
  const raw = await LocalStorage.getItem(CITIES_KEY);
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Keep only well-formed entries with a time zone the system knows.
    return parsed.filter((c): c is SavedCity => {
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

export async function saveCities(cities: SavedCity[]) {
  await LocalStorage.setItem(CITIES_KEY, JSON.stringify(cities));
}

export async function savePrimary(key: string | undefined) {
  if (key) await LocalStorage.setItem(PRIMARY_KEY, key);
  else await LocalStorage.removeItem(PRIMARY_KEY);
}

/**
 * Cities and the primary city. The first time a saved city is in the local time zone and no primary
 * city is set, that city becomes the primary one: it is most likely where the user lives.
 */
/** Cities and the primary city. No primary city yet means the user has not been onboarded. */
export async function loadState(): Promise<{ cities: SavedCity[]; primaryKey?: string }> {
  const cities = await loadCities();
  const stored = await LocalStorage.getItem(PRIMARY_KEY);
  const primaryKey = typeof stored === "string" && cities.some((c) => cityKey(c) === stored) ? stored : undefined;
  return { cities, primaryKey };
}

/**
 * Puts `city` on the Primary card. When the card is full, the city in its last place goes back to
 * your other cities and is returned as `bumped`. Cards past the limit, from older versions, are
 * tidied away at the same time, so the card always shows exactly what's marked.
 */
export function putOnCard(
  cities: SavedCity[],
  primaryKey: string | undefined,
  city: SavedCity,
): { next: SavedCity[]; bumped?: SavedCity } {
  const onCard = layout(cities, primaryKey).favorites.filter((c) => c !== city);
  const bumped = onCard.length >= WIDGET_LIMIT ? onCard[WIDGET_LIMIT - 1] : undefined;
  const keep = new Set(onCard.filter((c) => c !== bumped));
  const placed = { ...city, inWidget: true };
  const rest = cities.filter((c) => c !== city).map((c) => (keep.has(c) ? c : { ...c, inWidget: false }));
  // Card order follows list order: place the city just after the last one staying on the card.
  const lastKept = [...keep].pop();
  const at = lastKept ? cities.filter((c) => c !== city).indexOf(lastKept) + 1 : 0;
  rest.splice(at, 0, placed);
  return { next: rest, bumped };
}

/** Takes `city` off the Primary card; it stays in your cities. */
export const takeOffCard = (cities: SavedCity[], city: SavedCity) =>
  cities.map((c) => (c === city ? { ...c, inWidget: false } : c));

/** Swaps the two cities on the card, which swaps them on the card and in the widget. */
export function swapCard(cities: SavedCity[], primaryKey: string | undefined) {
  const [a, b] = layout(cities, primaryKey).favorites;
  if (!a || !b) return cities;
  const next = [...cities];
  const i = next.indexOf(a);
  const j = next.indexOf(b);
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
