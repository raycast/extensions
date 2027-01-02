// Which calendars Navigate Calendar shows, picked in its dropdown. The Next Event widget reads the same
// choice. No Raycast APIs in this file: the tests run it in plain Node.
import type { CalendarSet } from "./calendar-sets";
import type { CalendarItem } from "./types";

/** Where the choice is kept, in the extension's Cache (useCachedState). */
export const SCOPE_KEY = "navigate-calendar-scope";

/**
 * Dropdown value: "all" | "set:<setId>" | "cal:<calendarId>".
 * Loader argument (and cache key): "all" | "ids:<sorted,ids>", so editing a set's
 * calendars changes the key and refetches, while renaming it does not.
 */
export function scopeToArg(scope: string, sets: CalendarSet[] | undefined): string {
  if (scope.startsWith("cal:")) return `ids:${scope.slice(4)}`;
  if (scope.startsWith("set:")) {
    const set = sets?.find((s) => `set:${s.id}` === scope);
    return set ? `ids:${[...set.calendarIds].sort().join(",")}` : "all";
  }
  return "all";
}

export function scopeIsValid(scope: string, sets?: CalendarSet[], calendars?: CalendarItem[]): boolean {
  if (scope === "all") return true;
  // Until the lists load, keep the stored choice rather than flashing All Calendars.
  if (scope.startsWith("set:")) return !sets || sets.some((s) => `set:${s.id}` === scope);
  if (scope.startsWith("cal:")) return !calendars || calendars.some((c) => `cal:${c.id}` === scope);
  return false;
}

export function idsForArg(scopeArg: string): string[] | undefined {
  if (scopeArg.startsWith("ids:")) return scopeArg.slice(4).split(",").filter(Boolean);
  return undefined;
}

/** The choice as useCachedState stores it (JSON), or all calendars when there's none that reads. */
export function storedScope(cached: string | undefined): string {
  try {
    const scope: unknown = JSON.parse(cached ?? "");
    return typeof scope === "string" ? scope : "all";
  } catch {
    return "all";
  }
}
