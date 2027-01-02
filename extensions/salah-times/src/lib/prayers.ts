import {
  CalculationMethod,
  CalculationParameters,
  Coordinates,
  HighLatitudeRule,
  Madhab,
  PolarCircleResolution,
  PrayerTimes,
} from "adhan";
import { toHijri } from "./hijri";
import type { Place } from "./location";
import type { Prefs } from "./preferences";

export type Kind = "fajr" | "sunrise" | "dhuhr" | "asr" | "maghrib" | "isha" | "lastThird";

export type PrayerEvent = {
  /** Stable across runs: the kind and the civil date it belongs to. */
  id: string;
  kind: Kind;
  time: Date;
  name: string;
};

type MethodName = keyof typeof CalculationMethod;

// The method most mosques use in each country. Anything not listed falls back to Muslim World League.
const METHOD_BY_COUNTRY: Record<string, MethodName> = {
  US: "NorthAmerica",
  CA: "NorthAmerica",
  SA: "UmmAlQura",
  YE: "UmmAlQura",
  AE: "Dubai",
  KW: "Kuwait",
  QA: "Qatar",
  BH: "Qatar",
  SG: "Singapore",
  MY: "Singapore",
  ID: "Singapore",
  BN: "Singapore",
  TR: "Turkey",
  IR: "Tehran",
  EG: "Egyptian",
  SY: "Egyptian",
  IQ: "Egyptian",
  LB: "Egyptian",
  JO: "Egyptian",
  PS: "Egyptian",
  LY: "Egyptian",
  SD: "Egyptian",
  PK: "Karachi",
  IN: "Karachi",
  BD: "Karachi",
  AF: "Karachi",
  GB: "MoonsightingCommittee",
};

/** Display names, matching the Calculation Method preference in package.json. */
const METHOD_TITLES: Partial<Record<MethodName, string>> = {
  MuslimWorldLeague: "Muslim World League",
  NorthAmerica: "ISNA (North America)",
  UmmAlQura: "Umm al-Qura (Makkah)",
  Egyptian: "Egyptian General Authority",
  Karachi: "University of Islamic Sciences, Karachi",
  Turkey: "Turkey (Diyanet)",
  MoonsightingCommittee: "Moonsighting Committee",
};

export function methodTitle(method: MethodName): string {
  return METHOD_TITLES[method] ?? method;
}

export function methodFor(prefs: Prefs, place: Place): MethodName {
  if (prefs.calculationMethod && prefs.calculationMethod !== "auto" && prefs.calculationMethod in CalculationMethod) {
    return prefs.calculationMethod as MethodName;
  }
  return METHOD_BY_COUNTRY[place.country] ?? "MuslimWorldLeague";
}

function hijriAdjustment(prefs: Prefs): number {
  return parseInt(prefs.hijriAdjustment || "0", 10);
}

function parameters(prefs: Prefs, place: Place, coordinates: Coordinates, date: Date): CalculationParameters {
  const method = methodFor(prefs, place);
  const params = CalculationMethod[method]();
  params.madhab = prefs.asrMethod === "hanafi" ? Madhab.Hanafi : Madhab.Shafi;
  params.highLatitudeRule = HighLatitudeRule.recommended(coordinates);
  // Without this, places past the polar circles get no sunrise or sunset for weeks at a time.
  params.polarCircleResolution = PolarCircleResolution.AqrabYaum;
  // Umm al-Qura sets Isha 2 hours after Maghrib during Ramadan instead of 90 minutes.
  if (method === "UmmAlQura" && toHijri(date, hijriAdjustment(prefs)).month === 9) params.ishaInterval = 120;
  return params;
}

const NAMES: Record<string, [string, string]> = {
  fajr: ["Fajr", "الفجر"],
  suhoor: ["Suhoor ends", "نهاية السحور"],
  sunrise: ["Sunrise", "الشروق"],
  dhuhr: ["Dhuhr", "الظهر"],
  jumuah: ["Jumu'ah", "الجمعة"],
  asr: ["Asr", "العصر"],
  maghrib: ["Maghrib", "المغرب"],
  iftar: ["Iftar", "الإفطار"],
  isha: ["Isha", "العشاء"],
  lastThird: ["Last third", "الثلث الأخير"],
};

function nameFor(kind: Kind, date: Date, prefs: Prefs): string {
  const ramadan = prefs.ramadanMode && toHijri(date, hijriAdjustment(prefs)).month === 9;
  let key: string = kind;
  if (kind === "dhuhr" && date.getDay() === 5) key = "jumuah";
  if (kind === "fajr" && ramadan) key = "suhoor";
  if (kind === "maghrib" && ramadan) key = "iftar";
  const [latin, arabic] = NAMES[key];
  if (prefs.prayerNames === "arabic") return arabic;
  if (prefs.prayerNames === "both") return `${latin} · ${arabic}`;
  return latin;
}

/** A time zone the runtime knows, or undefined for the Mac's own. */
function validZone(timeZone: string | undefined): string | undefined {
  if (!timeZone) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return undefined;
  }
}

/** Year, month (0-based) and day of `date` on the clock of `timeZone`. */
function civilParts(date: Date, timeZone: string | undefined): [number, number, number] {
  const zone = validZone(timeZone);
  if (!zone) return [date.getFullYear(), date.getMonth(), date.getDate()];
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const read = (type: string) => parseInt(parts.find((p) => p.type === type)?.value ?? "0", 10);
  return [read("year"), read("month") - 1, read("day")];
}

/**
 * The calendar day `offset` days from `now` at the place, as local noon on that date.
 * adhan and the Hijri helpers read the year, month and day from it, so they get the place's date
 * even when the Mac is in another time zone.
 */
export function civilDay(now: Date, timeZone: string | undefined, offset = 0): Date {
  const [year, month, day] = civilParts(now, timeZone);
  return new Date(year, month, day + offset, 12);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
}

/** Identifies a civil day made by `civilDay`. */
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function isValid(date: Date): boolean {
  return !Number.isNaN(date.getTime());
}

const MINUTE_MS = 60_000;

/** One civil day's times, plus the start of the last third of the night that follows it. */
export function dayTimes(place: Place, date: Date, prefs: Prefs) {
  const coordinates = new Coordinates(place.latitude, place.longitude);
  const today = addDays(date, 0);
  const tomorrow = addDays(date, 1);
  const day = new PrayerTimes(coordinates, today, parameters(prefs, place, coordinates, today));
  const nextDay = new PrayerTimes(coordinates, tomorrow, parameters(prefs, place, coordinates, tomorrow));
  const night = nextDay.fajr.getTime() - day.maghrib.getTime();
  // Rounded to the minute like adhan's own times, so the countdown ends at the time shown.
  const lastThird = new Date(Math.round((day.maghrib.getTime() + (night * 2) / 3) / MINUTE_MS) * MINUTE_MS);
  return { day, lastThird };
}

/** Every event from yesterday through the day after tomorrow, in time order. */
export function timeline(place: Place, now: Date, prefs: Prefs): PrayerEvent[] {
  const events: PrayerEvent[] = [];
  for (let offset = -1; offset <= 2; offset++) {
    const date = civilDay(now, place.timeZone, offset);
    const { day, lastThird } = dayTimes(place, date, prefs);
    const add = (kind: Kind, time: Date) =>
      isValid(time) &&
      events.push({
        id: `${kind}-${dayKey(date)}`,
        kind,
        time,
        name: nameFor(kind, date, prefs),
      });
    add("fajr", day.fajr);
    add("sunrise", day.sunrise);
    add("dhuhr", day.dhuhr);
    add("asr", day.asr);
    add("maghrib", day.maghrib);
    add("isha", day.isha);
    add("lastThird", lastThird);
  }
  return events.sort((a, b) => a.time.getTime() - b.time.getTime());
}

/** Whether the countdown may target this event. The last third only counts if the user asked for it. */
function isTarget(event: PrayerEvent, prefs: Prefs): boolean {
  return event.kind !== "lastThird" || prefs.afterIsha === "lastThird";
}

export type Moment = {
  /** The last event that has passed. */
  previous: PrayerEvent;
  /** What the countdown targets. */
  next: PrayerEvent;
  /** The events after `next`, in order. */
  after: PrayerEvent[];
};

/** Undefined only if no time could be worked out at all, which `timeline` should never allow. */
export function moment(place: Place, now: Date, prefs: Prefs): Moment | undefined {
  // The last third is left out everywhere unless it is the target, so the rows and the timer's
  // starting point agree with the setting.
  const events = timeline(place, now, prefs).filter((e) => isTarget(e, prefs));
  const nextIndex = events.findIndex((e) => e.time > now);
  if (nextIndex < 0) return undefined;
  return {
    previous: events[nextIndex - 1] ?? events[nextIndex],
    next: events[nextIndex],
    after: events.slice(nextIndex + 1),
  };
}

/** A clock time at the place. */
export function formatTime(date: Date, timeZone?: string): string {
  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: validZone(timeZone),
  });
}

export function isTomorrowOrLater(date: Date, now: Date, timeZone?: string): boolean {
  return civilParts(date, timeZone).join() !== civilParts(now, timeZone).join() && date > now;
}

export function shortWeekday(date: Date, timeZone?: string): string {
  return date.toLocaleDateString(undefined, { weekday: "short", timeZone: validZone(timeZone) });
}

export function minutesUntil(date: Date, now: Date): number {
  return Math.max(0, Math.ceil((date.getTime() - now.getTime()) / 60_000));
}

export function untilText(date: Date, now: Date): string {
  const minutes = minutesUntil(date, now);
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `in ${hours} h ${rest} min` : `in ${hours} h`;
}
