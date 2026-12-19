import { getHolidays } from "feiertagejs";
import type { WorkCalendar } from "./types";

export const regions = {
  none: "Off",
  BUND: "Deutschland (bundesweit)",
  BW: "Baden-Württemberg",
  BY: "Bayern",
  BE: "Berlin",
  BB: "Brandenburg",
  HB: "Bremen",
  HH: "Hamburg",
  HE: "Hessen",
  MV: "Mecklenburg-Vorpommern",
  NI: "Niedersachsen",
  NW: "Nordrhein-Westfalen",
  RP: "Rheinland-Pfalz",
  SL: "Saarland",
  SN: "Sachsen",
  ST: "Sachsen-Anhalt",
  SH: "Schleswig-Holstein",
  TH: "Thüringen",
};

export type WorkPlan = {
  from: string;
  region: keyof typeof regions;
  // Monday through Sunday. Omit to keep using the weekly preferences.
  minutes?: number[];
};

export function planAt(calendar: WorkCalendar, key: string) {
  return calendar.plans?.findLast((plan) => plan.from <= key);
}

export function baseScheduleAt(calendar: WorkCalendar, key: string) {
  return calendar.previous.find((period) => key < period.until) ?? calendar.schedule;
}

const holidays = new Map<string, Map<string, string>>();

export function holidayName(key: string, region: WorkPlan["region"] = "none") {
  if (region === "none") return;
  const year = Number(key.slice(0, 4));
  const cacheKey = region + year;
  let dates = holidays.get(cacheKey);
  if (!dates) {
    dates = new Map();
    for (const holiday of getHolidays(year, region)) {
      // Only include state-wide holidays. Bavaria observes this in selected municipalities.
      if (region === "BY" && holiday.name === "MARIAHIMMELFAHRT") continue;
      if (year < 2017 && ["HB", "HH", "NI", "SH"].includes(region) && holiday.name === "REFORMATIONSTAG") continue;
      // feiertagejs represents calendar dates as noon UTC. Its local dateString can be a day ahead.
      dates.set(holiday.date.toISOString().slice(0, 10), holiday.translate("de") ?? holiday.name);
    }
    if (region === "BE" && [2020, 2025].includes(year)) dates.set(`${year}-05-08`, "Tag der Befreiung");
    holidays.set(cacheKey, dates);
  }
  return dates.get(key);
}
