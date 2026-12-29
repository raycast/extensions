// Turns "busy from, busy until" into the days and times worth offering. No Raycast in here, so tests can reach it.
export type Show = "work" | "full" | "level_1" | "level_2" | "level_3";
export type Busy = { start: string; end: string };
/** A time each week that a level may use, as chosen in Life OS. Days are 0 (Sunday) to 6; an end of 00:00 is midnight. */
export type LevelTime = { level: number; days: number[]; start: string; end: string };
export type Time = { value: string; start: Date; open: boolean };
export type Day = { value: string; date: Date; times: Time[]; open: boolean };
/** For each day of the week, Sunday first, the stretches that may be used, in minutes from midnight. */
export type Week = [from: number, to: number][][];

export const DAYS_AHEAD = 14;
const STEP_MINUTES = 30;
const WHOLE_DAY = 24 * 60;
const pad = (value: number) => String(value).padStart(2, "0");
const clockMinutes = (clock: string) => {
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
};
const emptyWeek = (): Week => Array.from({ length: 7 }, () => []);

function merge(stretches: [number, number][]): [number, number][] {
  const merged: [number, number][] = [];
  for (const [from, to] of [...stretches].sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
}

function without(stretches: [number, number][], kept: [number, number][]): [number, number][] {
  return kept.reduce(
    (left, [from, to]) =>
      left.flatMap(([start, end]): [number, number][] =>
        to <= start || from >= end
          ? [[start, end]]
          : [
              ...(from > start ? [[start, from] as [number, number]] : []),
              ...(to < end ? [[to, end] as [number, number]] : []),
            ],
      ),
    stretches,
  );
}

/**
 * What a kind of meeting may use. A Level 1 meeting can take any level's time; Level 2 takes Level 2 or 3;
 * Level 3 only its own. Where two levels claim the same time, the more important one keeps it.
 */
export function levelWeek(times: LevelTime[], level: number): Week {
  return emptyWeek().map((_, day) => {
    const on = (keep: (item: LevelTime) => boolean) =>
      times
        .filter((item) => item.days.includes(day) && keep(item))
        .map((item): [number, number] => [clockMinutes(item.start), clockMinutes(item.end) || WHOLE_DAY]);
    return merge(
      without(
        on((item) => item.level >= level),
        on((item) => item.level < level),
      ),
    );
  });
}

/** Monday to Friday, inside the person's Life OS work hours. */
export function workWeek(hours: { start: string; end: string }): Week {
  const from = clockMinutes(hours.start);
  const to = clockMinutes(hours.end) || WHOLE_DAY;
  const day: [number, number] = to > from ? [from, to] : [9 * 60, 17 * 60];
  return emptyWeek().map((_, index) => (index === 0 || index === 6 ? [] : [day]));
}

/** What can be shown: work hours until the person has set levels in Life OS, then the levels that have any time. */
export function showsFor(times: LevelTime[]): Show[] {
  const levels = [1, 2, 3].filter((level) => levelWeek(times, level).some((day) => day.length));
  return [...(levels.length ? levels.map((level) => `level_${level}` as Show) : (["work"] as Show[])), "full"];
}

export function weekFor(show: Show, hours: { start: string; end: string }, times: LevelTime[]): Week | null {
  if (show === "full") return null;
  return show === "work" ? workWeek(hours) : levelWeek(times, Number(show.slice(-1)));
}

const dayAfter = (day: Date, days = 1) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
const clockOf = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/**
 * The next two weeks. With a week to go by, only its days, and only the open times that fit whole inside it.
 * Without one (the full calendar), every time, with the busy ones marked.
 */
export function openDays(busy: Busy[], week: Week | null, minutes: number, now = new Date()): Day[] {
  const taken = busy.map((item) => ({ start: Date.parse(item.start), end: Date.parse(item.end) }));
  const isOpen = (start: number) => !taken.some((item) => start < item.end && start + minutes * 60_000 > item.start);
  const days: Day[] = [];

  for (let ahead = 0; ahead < DAYS_AHEAD; ahead += 1) {
    const date = dayAfter(now, ahead);
    const at = (minute: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, minute).getTime();
    const stretches = (week ? week[date.getDay()] : [[0, WHOLE_DAY]]).map(([from, to]) => [at(from), at(to)]);
    if (!stretches.length) continue;

    // Every half hour, plus the moment a stretch opens or something busy ends, so a gap from 10:15 is offered at 10:15.
    const starts = new Set<number>(stretches.map(([from]) => from));
    for (let minute = 0; minute < WHOLE_DAY; minute += STEP_MINUTES) starts.add(at(minute));
    const quarter = 15 * 60_000;
    for (const item of taken) starts.add(Math.ceil(item.end / quarter) * quarter);

    const times = [...starts]
      .filter((start) => start > now.getTime())
      .filter((start) =>
        stretches.some(([from, to]) => start >= from && (week ? start + minutes * 60_000 <= to : start < to)),
      )
      .sort((a, b) => a - b)
      .map((start) => ({ value: clockOf(new Date(start)), start: new Date(start), open: isOpen(start) }))
      .filter((time) => !week || time.open)
      // The hour that repeats when clocks go back would otherwise be listed twice.
      .filter((time, index, all) => all.findIndex((other) => other.value === time.value) === index);
    days.push({
      value: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
      date,
      times,
      open: times.some((time) => time.open),
    });
  }
  return days;
}
