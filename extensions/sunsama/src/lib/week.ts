/**
 * Pure helpers for laying a week out: which days it covers, which day a task
 * belongs under, and which tasks a widget has room for.
 */
import type { DayTasks } from "./sunsama-client";
import { addDays } from "./date";
import { Task } from "./types";

/** The first day of the week holding `day`. `startsOn` is 0 (Sun) to 6 (Sat). */
export function weekStart(day: string, startsOn: number): string {
  const weekday = new Date(`${day}T00:00:00`).getDay();
  return addDays(day, -((weekday - startsOn + 7) % 7));
}

/** The first day of the week after the one holding `day`. */
export function nextWeekStart(day: string, startsOn: number): string {
  return addDays(weekStart(day, startsOn), 7);
}

/** The seven days of the week beginning on `start`. */
export function weekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** The `weekStartsOn` preference as a weekday number; Monday by default. */
export function parseWeekStart(preference: string | undefined): number {
  return preference === "0" || preference === "6" ? Number(preference) : 1;
}

/**
 * List each task under one day only. Sunsama rolls unfinished work forward, so
 * the same task can come back for its own day and for today; today wins, then
 * the day it is scheduled to, then the first day it appears on. `allIds` is
 * left alone, because reordering a day needs its complete set.
 */
export function dedupeWeek(days: DayTasks[], today: string): DayTasks[] {
  const home = new Map<string, string>();
  for (const { day, tasks } of days) {
    for (const task of tasks) {
      const current = home.get(task.id);
      if (
        current === undefined ||
        day === today ||
        (current !== today && day === task.scheduledDate)
      ) {
        home.set(task.id, day);
      }
    }
  }
  return days.map((d) => ({
    ...d,
    tasks: d.tasks.filter((t) => home.get(t.id) === d.day),
  }));
}

/**
 * Put a task under another day. It leaves the list only when that day isn't
 * one of the loaded ones.
 */
export function moveToDay(
  days: DayTasks[],
  taskId: string,
  target: string,
): DayTasks[] {
  const task = days.flatMap((d) => d.tasks).find((t) => t.id === taskId);
  return days.map((d) => {
    const tasks = d.tasks.filter((t) => t.id !== taskId);
    const allIds = d.allIds.filter((id) => id !== taskId);
    return task && d.day === target
      ? {
          ...d,
          tasks: [...tasks, { ...task, scheduledDate: target }],
          allIds: [...allIds, taskId],
        }
      : { ...d, tasks, allIds };
  });
}

/**
 * Trade two tasks' places in a day's full order. Every other task, hidden ones
 * included, keeps its own.
 */
export function swapTasks(ids: string[], a: string, b: string): string[] {
  return ids.map((id) => (id === a ? b : id === b ? a : id));
}

/** The most items a widget shows; Raycast leaves out the rest. */
export const WIDGET_LIMIT = 12;

/**
 * The unfinished tasks worth a widget's limited room, most pressing first:
 * running timers, then today, then the days ahead, then days already past.
 */
export function widgetTasks(
  days: DayTasks[],
  today: string,
): Array<{ task: Task; day: string }> {
  const rank = ({ task, day }: { task: Task; day: string }) =>
    task.isRunning ? 0 : day === today ? 1 : day > today ? 2 : 3;
  return days
    .flatMap(({ day, tasks }) => tasks.map((task) => ({ task, day })))
    .filter(({ task }) => !task.completed)
    .sort((a, b) => rank(a) - rank(b)) // stable, so day order holds
    .slice(0, WIDGET_LIMIT);
}
