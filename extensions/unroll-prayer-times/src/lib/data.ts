import { getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useState } from "react";

import { resolvePlace, PlaceNotFoundError, type Place } from "./location";
import { methodForCountry, type AsrSchool } from "./methods";
import { moments } from "./schedule";
import { getDaysAround, type Calc, type Day } from "./times";

export type PrayerData = { place: Place; calc: Calc; days: Day[] };

/** The place and calculation the settings ask for. */
export async function loadSettings(): Promise<{ place: Place; calc: Calc }> {
  const prefs = getPreferenceValues<Preferences>();
  const place = await resolvePlace(prefs.city);
  const method = !prefs.method || prefs.method === "auto" ? methodForCountry(place.country) : Number(prefs.method);
  const school = (prefs.school === "1" ? 1 : 0) as AsrSchool;
  return { place, calc: { method, school } };
}

export async function loadPrayerData(now = new Date()): Promise<PrayerData> {
  const { place, calc } = await loadSettings();
  return { place, calc, days: await getDaysAround(place, calc, now) };
}

/** The data every view and widget starts from, kept between runs so cards draw at once. */
export function usePrayerData() {
  const prefs = getPreferenceValues<Preferences>();
  // The day is part of the key, so a new day loads new days even from a kept card.
  const day = new Date().toDateString();
  return useCachedPromise(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    (_city: string, _method: string, _school: string, _day: string) => loadPrayerData(),
    [prefs.city ?? "", prefs.method ?? "auto", prefs.school ?? "0", day],
    // Errors are shown in the view or card itself; widgets may not show a toast on their own.
    { onError: () => {} },
  );
}

/** What to tell someone when the times could not be loaded. */
export function errorText(error: Error | undefined): { title: string; subtitle: string } {
  if (error instanceof PlaceNotFoundError) {
    return { title: `Couldn't find ${error.city}`, subtitle: "Check the City setting, like Copenhagen, Denmark" };
  }
  return { title: "Couldn't load prayer times", subtitle: "Check your connection and try again" };
}

/**
 * The time now. It moves on when the next time of the day begins, and every `everyMs` when given, so a card that
 * stays on screen turns to the next prayer by itself.
 */
export function useNow(days: Day[] | undefined, everyMs?: number): Date {
  const [now, setNow] = useState(() => new Date());
  const nextAt = days
    ? moments(days)
        .find((m) => m.at.getTime() > now.getTime())
        ?.at.getTime()
    : undefined;
  useEffect(() => {
    const timers: NodeJS.Timeout[] = [];
    if (nextAt) {
      // If that time began while the data loaded, catch up at once, then wait for the one after it.
      const wait = Math.max(0, nextAt - Date.now() + 500);
      if (wait < 2 ** 31 - 1) timers.push(setTimeout(() => setNow(new Date()), wait));
    }
    if (everyMs) timers.push(setInterval(() => setNow(new Date()), everyMs));
    return () => timers.forEach((t) => clearTimeout(t));
  }, [nextAt, everyMs]);
  return now;
}
