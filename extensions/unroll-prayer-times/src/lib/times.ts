import { Cache } from "@raycast/api";

import { diyanetIsha } from "./diyanet";
import { diyanetPlaceFor } from "./diyanet-places";
import { HIJRI_MONTHS } from "./hijri";
import { METHOD_DIYANET, type AsrSchool } from "./methods";
import type { Place } from "./location";

/**
 * Prayer times come from the AlAdhan API, as in the Unroll app, never worked out on the device. With the Diyanet
 * method in Denmark, Diyanet's own calendar is read through ezanvakti, and AlAdhan fills the days it does not reach.
 */

export type EventName = "fajr" | "sunrise" | "dhuhr" | "asr" | "maghrib" | "isha";
export const EVENTS: EventName[] = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"];
export type PrayerName = Exclude<EventName, "sunrise">;

export type Day = {
  /** YYYY-MM-DD on the place's own calendar */
  dateKey: string;
  hijri: { day: number; month: number; year: number };
  /** ISO times with the place's UTC offset, so "2026-12-11T06:09:00+01:00" */
  times: Record<EventName, string>;
};

export type Calc = { method: number; school: AsrSchool };

const ALADHAN = "https://api.aladhan.com/v1";
const EZANVAKTI = "https://ezanvakti.emushaf.net";

/** Diyanet's safety minutes as AlAdhan's `tune`: Imsak, Fajr, Sunrise, Dhuhr, Asr, Maghrib, Sunset, Isha, Midnight. */
const DIYANET_TUNE = "0,0,-7,5,4,7,7,0,0";

function methodQuery(place: Place, calc: Calc): string {
  if (calc.method !== METHOD_DIYANET) return `method=${calc.method}`;
  const method =
    diyanetIsha(place.latitude, place.country) === 16
      ? `method=99&methodSettings=18,null,16&tune=${DIYANET_TUNE}`
      : "method=13";
  return `${method}&latitudeAdjustmentMethod=3&calendarMethod=DIYANET`;
}

type RawDay = {
  timings: Record<string, string>;
  date: { gregorian: { date: string }; hijri: { day: string; year: string; month: { number: number } } };
};

const clean = (s: string) => s.split(" ")[0];

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json();
}

async function aladhanMonth(place: Place, calc: Calc, year: number, month: number): Promise<Day[]> {
  const url = `${ALADHAN}/calendar/${year}/${month}?latitude=${place.latitude}&longitude=${place.longitude}&${methodQuery(place, calc)}&school=${calc.school}&iso8601=true`;
  const json = (await fetchJson(url)) as { data?: RawDay[] };
  if (!Array.isArray(json.data)) throw new Error("Unexpected prayer times response");
  return json.data.map((d) => {
    const [dd, mm, yyyy] = d.date.gregorian.date.split("-");
    const t = d.timings;
    return {
      dateKey: `${yyyy}-${mm}-${dd}`,
      hijri: { day: Number(d.date.hijri.day), month: d.date.hijri.month.number, year: Number(d.date.hijri.year) },
      times: {
        fajr: clean(t.Fajr),
        sunrise: clean(t.Sunrise),
        dhuhr: clean(t.Dhuhr),
        asr: clean(t.Asr),
        maghrib: clean(t.Maghrib),
        isha: clean(t.Isha),
      },
    };
  });
}

type Vakit = {
  MiladiTarihKisa: string;
  HicriTarihKisa: string;
  Imsak: string;
  Gunes: string;
  Ogle: string;
  Ikindi: string;
  Aksam: string;
  Yatsi: string;
};

const vakitKey = (v: Vakit) => {
  const [d, m, y] = v.MiladiTarihKisa.split(".");
  return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
};

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const nextDateKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
};

/** "+01:00" at the end of an ISO time. */
export function offsetOf(iso: string): string {
  const m = /([+-]\d{2}):?(\d{2})$/.exec(iso);
  return m ? `${m[1]}:${m[2]}` : "+00:00";
}

function vakitToDay(v: Vakit, offset: string): Day {
  const dateKey = vakitKey(v);
  const [hd, hm, hy] = v.HicriTarihKisa.split(".").map(Number);
  const at = (hhmm: string, key = dateKey) => `${key}T${hhmm}:00${offset}`;
  return {
    dateKey,
    hijri: { day: hd, month: hm, year: hy },
    times: {
      fajr: at(v.Imsak),
      sunrise: at(v.Gunes),
      dhuhr: at(v.Ogle),
      asr: at(v.Ikindi),
      maghrib: at(v.Aksam),
      // Far north in summer Isha can fall after midnight; it then belongs to the next date.
      isha: minutesOf(v.Yatsi) < minutesOf(v.Aksam) ? at(v.Yatsi, nextDateKey(dateKey)) : at(v.Yatsi),
    },
  };
}

async function diyanetDays(placeId: string): Promise<Vakit[]> {
  const json = await fetchJson(`${EZANVAKTI}/vakitler/${encodeURIComponent(placeId)}`);
  if (!Array.isArray(json) || json.length === 0 || !(json[0] as Vakit).Imsak) throw new Error("Unexpected response");
  return json as Vakit[];
}

async function fetchMonth(place: Place, calc: Calc, year: number, month: number): Promise<Day[]> {
  const diyanetPlace =
    calc.method === METHOD_DIYANET ? diyanetPlaceFor(place.latitude, place.longitude, place.country) : undefined;
  if (!diyanetPlace) return aladhanMonth(place, calc, year, month);
  const [ours, theirs] = await Promise.allSettled([aladhanMonth(place, calc, year, month), diyanetDays(diyanetPlace)]);
  if (ours.status === "rejected") throw ours.reason;
  const prefix = `${year}-${String(month).padStart(2, "0")}-`;
  const byKey = new Map(
    (theirs.status === "fulfilled" ? theirs.value : [])
      .map((v) => [vakitKey(v), v] as const)
      .filter(([key]) => key.startsWith(prefix)),
  );
  return ours.value.map((d) => {
    const v = byKey.get(d.dateKey);
    if (!v) return d;
    const day = vakitToDay(v, offsetOf(d.times.dhuhr));
    // Diyanet does not publish the Hanafi Asr, so it comes from AlAdhan.
    return calc.school === 1 ? { ...day, times: { ...day.times, asr: d.times.asr } } : day;
  });
}

const cache = new Cache({ namespace: "months" });
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A month of days for a place, kept on disk. AlAdhan's months do not change, so they are kept for a week;
 * Diyanet's calendar only reaches about four weeks ahead, so those months are asked again every day.
 */
export async function getMonth(place: Place, calc: Calc, year: number, month: number): Promise<Day[]> {
  const key = `${place.latitude.toFixed(3)},${place.longitude.toFixed(3)}|${calc.method}|${calc.school}|${year}-${month}`;
  const hit = cache.get(key);
  const keepMs = calc.method === METHOD_DIYANET ? DAY_MS : 7 * DAY_MS;
  if (hit) {
    const saved = JSON.parse(hit) as { at: number; days: Day[] };
    if (Date.now() - saved.at < keepMs) return saved.days;
  }
  try {
    const days = await fetchMonth(place, calc, year, month);
    cache.set(key, JSON.stringify({ at: Date.now(), days }));
    return days;
  } catch (error) {
    // Offline: an old month is still right.
    if (hit) return (JSON.parse(hit) as { days: Day[] }).days;
    throw error;
  }
}

/** The days from yesterday to tomorrow (on the Mac's calendar, a day either side covers any time zone gap). */
export async function getDaysAround(place: Place, calc: Calc, now = new Date()): Promise<Day[]> {
  const months = new Map<string, [number, number]>();
  for (const shift of [-2, 0, 2]) {
    const d = new Date(now.getTime() + shift * DAY_MS);
    months.set(`${d.getFullYear()}-${d.getMonth()}`, [d.getFullYear(), d.getMonth() + 1]);
  }
  const all = await Promise.all([...months.values()].map(([y, m]) => getMonth(place, calc, y, m)));
  return all.flat().sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

export function hijriLabel(h: Day["hijri"]): string {
  return `${h.day} ${HIJRI_MONTHS[h.month - 1] ?? ""} ${h.year}`;
}

/** The Gregorian date (YYYY-MM-DD) of 1 Ramadan in a Hijri year, from AlAdhan. Kept, since it does not move. */
export async function ramadanStart(hijriYear: number): Promise<string> {
  const key = `ramadan-${hijriYear}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const json = (await fetchJson(`${ALADHAN}/hToG/01-09-${hijriYear}`)) as {
    data?: { gregorian?: { date?: string } };
  };
  const date = json.data?.gregorian?.date;
  if (!date) throw new Error("Unexpected calendar response");
  const [dd, mm, yyyy] = date.split("-");
  const value = `${yyyy}-${mm}-${dd}`;
  cache.set(key, value);
  return value;
}
