type DayKey = string;

const pad = (n: number) => String(n).padStart(2, "0");

export const toDayKey = (d: Date): DayKey => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const todayKey = (): DayKey => toDayKey(new Date());

export const fromDayKey = (k: DayKey): Date => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12);
};

/** Whether a well-formed day is on the calendar: 2026-02-31 is not. */
export const isRealDay = (k: DayKey): boolean => toDayKey(fromDayKey(k)) === k;

export const addDays = (k: DayKey, n: number): DayKey => {
  const d = fromDayKey(k);
  d.setDate(d.getDate() + n);
  return toDayKey(d);
};

export const diffDays = (from: DayKey, to: DayKey): number =>
  Math.round((fromDayKey(to).getTime() - fromDayKey(from).getTime()) / 86_400_000);

export const weekday = (k: DayKey): number => fromDayKey(k).getDay();

export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] as const;

export const shortDay = (k: DayKey): string => {
  const d = fromDayKey(k);
  return `${WEEKDAYS[d.getDay()]} ${pad(d.getDate())} ${MONTHS[d.getMonth()]}`;
};

export const relativeDay = (k: DayKey | null, today: DayKey): string => {
  if (!k) return "inbox";
  const n = diffDays(today, k);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return shortDay(k);
};
