import { NAMES } from "./brand";
import { clock, longDate } from "./format";
import type { Place } from "./location";
import { EVENTS, hijriLabel, type Day } from "./times";

/** A day's times as plain text, to paste into a message. */
export function dayText(day: Day, place: Place): string {
  const lines = EVENTS.map((name) => `${NAMES[name]} ${clock(day.times[name])}`);
  return [`Prayer times in ${place.name}, ${longDate(day.dateKey)} (${hijriLabel(day.hijri)})`, ...lines].join("\n");
}
