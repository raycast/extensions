import { EVENTS, offsetOf, type Day, type EventName } from "./times";

export type Moment = { name: EventName; at: Date; iso: string; dateKey: string };

/** Every time of every loaded day, in order. */
export function moments(days: Day[]): Moment[] {
  return days
    .flatMap((day) =>
      EVENTS.map((name) => ({ name, iso: day.times[name], at: new Date(day.times[name]), dateKey: day.dateKey })),
    )
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * YYYY-MM-DD at `now` on the place's own clock. The UTC offset is the one of the last time that began before `now`,
 * so a daylight-saving change inside the loaded days cannot move today. (Clocks change at night, after midnight and
 * before Fajr, so that time is always on the right side of midnight.)
 */
export function placeDateKey(days: Day[], now: Date): string {
  const all = moments(days);
  const before = all.filter((m) => m.at.getTime() <= now.getTime()).pop() ?? all[0];
  const offset = before ? offsetOf(before.iso) : "+00:00";
  const sign = offset.startsWith("-") ? -1 : 1;
  const [h, m] = offset.slice(1).split(":").map(Number);
  return new Date(now.getTime() + sign * (h * 60 + m) * 60000).toISOString().slice(0, 10);
}

export type Now = {
  /** The time that began last: the prayer that is on, or Sunrise between sunrise and Dhuhr. */
  current?: Moment;
  /** The next time to begin, Sunrise included. */
  next?: Moment;
  /** The next prayer, never Sunrise. */
  nextPrayer?: Moment;
  today?: Day;
  tomorrow?: Day;
};

export function whereNow(days: Day[], now: Date): Now {
  const all = moments(days);
  const t = now.getTime();
  const nextIndex = all.findIndex((m) => m.at.getTime() > t);
  const next = nextIndex >= 0 ? all[nextIndex] : undefined;
  const current = nextIndex > 0 ? all[nextIndex - 1] : nextIndex === -1 ? all[all.length - 1] : undefined;
  const nextPrayer = all.find((m) => m.at.getTime() > t && m.name !== "sunrise");
  const todayKey = placeDateKey(days, now);
  const todayIndex = days.findIndex((d) => d.dateKey === todayKey);
  return {
    current,
    next,
    nextPrayer,
    today: todayIndex >= 0 ? days[todayIndex] : undefined,
    tomorrow: todayIndex >= 0 ? days[todayIndex + 1] : undefined,
  };
}

/** When the given time ends: the next time after it begins (Fajr ends at sunrise, Isha at the next Fajr). */
export function endOf(days: Day[], m: Moment): Moment | undefined {
  return moments(days).find((x) => x.at.getTime() > m.at.getTime());
}
