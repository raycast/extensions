import { Adjustment, OvertimeAccount, Schedule, Session, WorkCalendar } from "./types";
import { dayKey, eachDayOfInterval, getDailyProgress } from "./utils";

export function parseDuration(input: string): number | undefined {
  const match = /^([+-]?)(\d{1,6})(?::([0-5]\d))?$/.exec(input.trim());
  if (!match) return undefined;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return (match[1] === "-" ? -1 : 1) * minutes * 60_000;
}

export function durationInput(ms: number) {
  const minutes = Math.round(Math.abs(ms) / 60_000);
  return `${ms < 0 ? "-" : ""}${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

export type ScheduleHistory = Pick<WorkCalendar, "schedule" | "previous">;

export function updateSchedule(
  history: ScheduleHistory | undefined,
  schedule: Schedule,
  today: string,
): ScheduleHistory {
  if (!history) return { schedule, previous: [] };
  const old = history.schedule;
  if (old.targetHours === schedule.targetHours && old.workDaysPerWeek === schedule.workDaysPerWeek) return history;
  // Multiple preference edits on the same day share one effective date.
  const previous = [...history.previous];
  if (previous.at(-1)?.until !== today) previous.push({ ...old, until: today });
  return { schedule, previous };
}

export function getDailyRows(sessions: Session[], calendar: WorkCalendar, start: Date, end: Date, now: Date) {
  const byDay = new Map<string, Session[]>();
  // Index once so a year of history doesn't scan every Session for each day.
  for (const session of sessions) {
    const from = new Date(Math.max(start.getTime(), Date.parse(session.start)));
    const to = session.end ? new Date(Math.min(now.getTime(), Date.parse(session.end))) : now;
    if (to <= from || from > end) continue;
    for (const date of eachDayOfInterval(from, to < end ? to : end)) {
      const key = dayKey(date);
      const group = byDay.get(key) ?? [];
      group.push(session);
      byDay.set(key, group);
    }
  }

  return eachDayOfInterval(start, end).map((day) => {
    const key = dayKey(day);
    const { summary, delta, credit, isWorkDay, leave, targetMs, holiday } = getDailyProgress(
      byDay.get(key) ?? [],
      day,
      calendar,
      now,
    );
    const missing = isWorkDay && !leave && !summary.slices.length && key < dayKey(now);
    return {
      key,
      isWorkDay,
      holiday,
      leave,
      targetMs,
      missing,
      net: summary.totals.net,
      delta,
      credit,
      breaks: summary.totals.breaks,
    };
  });
}

export type DailyRow = ReturnType<typeof getDailyRows>[number];

export function applyAccount(rows: DailyRow[], account: OvertimeAccount) {
  const adjustments = new Map<string, Adjustment[]>();
  for (const item of account.adjustments) {
    const group = adjustments.get(item.date) ?? [];
    group.push(item);
    adjustments.set(item.date, group);
  }

  let balance = account.openingMs;
  return rows
    .filter((row) => row.key >= account.start)
    .map((row) => {
      const entries = adjustments.get(row.key) ?? [];
      const change = row.credit + entries.reduce((sum, item) => sum + item.amountMs, 0);
      balance += change;
      return { ...row, entries, change, balance: Math.round(balance) };
    });
}

export function getBalance(sessions: Session[], calendar: WorkCalendar, account: OvertimeAccount, now: Date) {
  const start = new Date(`${account.start}T00:00:00`);
  const days = applyAccount(getDailyRows(sessions, calendar, start, now, now), account);
  const balance = days.at(-1)?.balance ?? account.openingMs;
  const today = days.at(-1);
  const remaining = today ? today.credit - today.delta : 0;
  return { days, balance: Math.round(balance), ifDoneToday: Math.round(balance - remaining) };
}

// Use integer seconds so pasted values remain numeric across spreadsheet locales.
export function dailyReport(days: ReturnType<typeof getBalance>["days"]) {
  const rows = days.map((day) =>
    [
      day.key,
      day.leave ?? (day.isWorkDay ? "Work day" : "Off"),
      ...[day.net, day.targetMs, day.credit, day.change - day.credit, day.balance].map((ms) => Math.round(ms / 1000)),
    ].join("\t"),
  );
  return ["Date\tDay type\tNet (s)\tTarget (s)\tCredited (s)\tAdjustments (s)\tBalance (s)", ...rows].join("\n");
}
