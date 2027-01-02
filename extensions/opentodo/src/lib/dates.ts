import {
  addDays,
  addMonths,
  addWeeks,
  format,
  getISOWeek,
  getISOWeekYear,
  getQuarter,
  parseISO,
  startOfDay,
} from "date-fns";
import type { Task, TaskDue } from "../api/types";

export function getLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function getLocalToday(now: Date = new Date()): string {
  return format(now, "yyyy-MM-dd");
}

export function getLocalNowHHMM(now: Date = new Date()): string {
  return format(now, "HH:mm");
}

export function daysBetween(fromYmd: string, toYmd: string): number | null {
  const from = parseISO(fromYmd);
  const to = parseISO(toYmd);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
  const diffMs = startOfDay(to).getTime() - startOfDay(from).getTime();
  return Math.round(diffMs / 86_400_000);
}

export function addDaysYmd(ymd: string, days: number): string {
  return format(addDays(parseISO(ymd), days), "yyyy-MM-dd");
}

export function addWeeksYmd(ymd: string, weeks: number): string {
  return format(addWeeks(parseISO(ymd), weeks), "yyyy-MM-dd");
}

export function addMonthsYmd(ymd: string, months: number): string {
  return format(addMonths(parseISO(ymd), months), "yyyy-MM-dd");
}

export function getCurrentWeekSector(now: Date = new Date()): string {
  const year = getISOWeekYear(now);
  const week = String(getISOWeek(now)).padStart(2, "0");
  return `${year}-W${week}`;
}

export function getNextWeekSector(now: Date = new Date()): string {
  return getCurrentWeekSector(addWeeks(now, 1));
}

export function getCurrentMonthSector(now: Date = new Date()): string {
  return format(now, "yyyy-MM");
}

export function getNextMonthSector(now: Date = new Date()): string {
  return format(addMonths(now, 1), "yyyy-MM");
}

export function getCurrentQuarterSector(now: Date = new Date()): string {
  return `${now.getFullYear()}-Q${getQuarter(now)}`;
}

export function getNextQuarterSector(now: Date = new Date()): string {
  return getCurrentQuarterSector(addMonths(now, 3));
}

export function isSectorCarriedOver(
  sector: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!sector) return false;
  if (/^\d{4}-W\d{2}$/.test(sector)) {
    return sector < getCurrentWeekSector(now);
  }
  if (/^\d{4}-\d{2}$/.test(sector)) {
    return sector < getCurrentMonthSector(now);
  }
  if (/^\d{4}-Q[1-4]$/.test(sector)) {
    return sector < getCurrentQuarterSector(now);
  }
  return false;
}

export function formatSectorLabel(
  sector: string,
  now: Date = new Date(),
): string {
  const carried = isSectorCarriedOver(sector, now);
  const weekMatch = /^(\d{4})-W(\d{2})$/.exec(sector);
  if (weekMatch) {
    const label = `Week ${Number(weekMatch[2])}, ${weekMatch[1]}`;
    if (sector === getCurrentWeekSector(now)) return `This Week (${sector})`;
    if (sector === getNextWeekSector(now)) return `Next Week (${sector})`;
    return carried ? `Carried · ${label}` : label;
  }
  const monthMatch = /^(\d{4})-(\d{2})$/.exec(sector);
  if (monthMatch) {
    const d = parseISO(`${sector}-01`);
    const label = Number.isNaN(d.getTime()) ? sector : format(d, "MMMM yyyy");
    if (sector === getCurrentMonthSector(now)) return `This Month (${label})`;
    return carried ? `Carried · ${label}` : label;
  }
  const quarterMatch = /^(\d{4})-Q([1-4])$/.exec(sector);
  if (quarterMatch) {
    const label = `Q${quarterMatch[2]} ${quarterMatch[1]}`;
    if (sector === getCurrentQuarterSector(now))
      return `This Quarter (${label})`;
    return carried ? `Carried · ${label}` : label;
  }
  return sector;
}

export function formatDurationMinutes(
  minutes: number | null | undefined,
): string {
  if (minutes === null || minutes === undefined || minutes <= 0) return "";
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function formatElapsedMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, "0")}m`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, "0")}s`;
  }
  return `${secs}s`;
}

export function formatDueLabel(
  due: TaskDue | null | undefined,
  today: string = getLocalToday(),
): string {
  if (!due?.date) return "";
  const delta = daysBetween(today, due.date);
  let dateLabel: string;
  if (delta === 0) {
    dateLabel = "Today";
  } else if (delta === 1) {
    dateLabel = "Tomorrow";
  } else if (delta === -1) {
    dateLabel = "Yesterday";
  } else if (delta !== null && delta > 1 && delta <= 6) {
    dateLabel = format(parseISO(due.date), "EEE");
  } else {
    const parsed = parseISO(due.date);
    dateLabel = Number.isNaN(parsed.getTime())
      ? due.date
      : format(
          parsed,
          due.date.slice(0, 4) === today.slice(0, 4) ? "MMM d" : "MMM d, yyyy",
        );
  }
  return due.time ? `${dateLabel} ${due.time}` : dateLabel;
}

export function formatDeadlineCountdown(
  deadline: string | null | undefined,
  today: string = getLocalToday(),
): { label: string; severity: "overdue" | "today" | "soon" | "future" } | null {
  if (!deadline) return null;
  const delta = daysBetween(today, deadline);
  if (delta === null) return { label: deadline, severity: "future" };
  if (delta < 0)
    return { label: `${Math.abs(delta)}d over`, severity: "overdue" };
  if (delta === 0) return { label: "Deadline today", severity: "today" };
  if (delta <= 7) return { label: `${delta}d left`, severity: "soon" };
  const parsed = parseISO(deadline);
  return {
    label: Number.isNaN(parsed.getTime()) ? deadline : format(parsed, "MMM d"),
    severity: "future",
  };
}

export function isTaskDeferred(
  task: Task,
  today: string = getLocalToday(),
): boolean {
  if (!task.start || task.start === "someday") return false;
  return task.start > today;
}

export function isTaskSomeday(task: Task): boolean {
  return task.start === "someday";
}

// Omit the time for a whole-day preview, e.g. tomorrow in Upcoming.
export function isTaskActiveOn(task: Task, date: string, time?: string) {
  if (isTaskSomeday(task) || isTaskDeferred(task, date)) return false;
  return (
    !time || task.start !== date || !task.start_time || task.start_time <= time
  );
}

export function isTaskOverdue(
  task: Task,
  today: string = getLocalToday(),
): boolean {
  if (task.completed_at || task.deleted_at) return false;
  if (task.due?.date && task.due.date < today) return true;
  if (task.deadline && task.deadline < today) return true;
  return false;
}

export function isTaskInToday(
  task: Task,
  today: string = getLocalToday(),
  now?: string,
  scheduledToday = false,
): boolean {
  if (task.completed_at || task.deleted_at) return false;
  if (
    !isTaskActiveOn(
      task,
      today,
      task.start_time ? (now ?? getLocalNowHHMM()) : undefined,
    )
  )
    return false;
  if (scheduledToday) return true;
  if (task.due?.date && task.due.date <= today) return true;
  if (task.deadline && task.deadline <= today) return true;
  if (task.start && task.start === today) return true;
  if ((task.evening || task.day_part) && !task.due?.date) return true;
  return false;
}

export function getEffectiveDayPart(
  task: Task,
  time: string | null | undefined = task.due?.time,
): "morning" | "afternoon" | "evening" | null {
  if (task.evening) return "evening";
  if (task.day_part === "morning" || task.day_part === "afternoon")
    return task.day_part;
  if (time) {
    const hour = Number(time.split(":")[0]);
    if (Number.isFinite(hour)) {
      if (hour < 12) return "morning";
      if (hour < 18) return "afternoon";
      return "evening";
    }
  }
  return null;
}

export function isTaskUpcoming(
  task: Task,
  today: string = getLocalToday(),
  maxDays?: number,
): boolean {
  if (task.completed_at || task.deleted_at) return false;
  if (isTaskSomeday(task)) return false;
  const targetDate = task.due?.date ?? task.deadline;
  if (!targetDate) return false;
  if (targetDate <= today) return false;
  if (maxDays !== undefined) {
    const delta = daysBetween(today, targetDate);
    return delta !== null && delta > 0 && delta <= maxDays;
  }
  return true;
}

export function isTaskCompletedToday(
  task: Task,
  today: string = getLocalToday(),
): boolean {
  if (!task.completed_at || task.deleted_at) return false;
  return format(new Date(task.completed_at), "yyyy-MM-dd") === today;
}

export function formatRelativeTimestamp(
  tsMs: number | null | undefined,
): string {
  if (!tsMs) return "";
  const date = new Date(tsMs);
  if (Number.isNaN(date.getTime())) return "";
  return format(date, "MMM d, HH:mm");
}
