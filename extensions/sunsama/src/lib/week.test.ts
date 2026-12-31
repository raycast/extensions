import { describe, expect, it } from "vitest";
import type { DayTasks } from "./sunsama-client";
import { Task } from "./types";
import {
  dedupeWeek,
  moveToDay,
  nextWeekStart,
  parseWeekStart,
  swapTasks,
  WIDGET_LIMIT,
  weekDays,
  weekStart,
  widgetTasks,
} from "./week";

const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id,
  title: id,
  completed: false,
  subtasks: [],
  isRunning: false,
  trackedSeconds: 0,
  ownTimerRunning: false,
  timeSlots: [],
  ...extra,
});
const day = (name: string, ...tasks: Task[]): DayTasks => ({
  day: name,
  tasks,
  allIds: tasks.map((t) => t.id),
});

describe("weekStart", () => {
  it("finds the first day for each week start", () => {
    // 2026-12-30 is a Wednesday.
    expect(weekStart("2026-12-30", 1)).toBe("2026-12-28");
    expect(weekStart("2026-12-30", 0)).toBe("2026-12-27");
    expect(weekStart("2026-12-30", 6)).toBe("2026-12-26");
  });

  it("keeps the first day, and puts Sunday at the end of a Monday week", () => {
    expect(weekStart("2026-12-28", 1)).toBe("2026-12-28");
    expect(weekStart("2027-01-03", 1)).toBe("2026-12-28");
  });

  it("covers seven days across a year boundary", () => {
    const days = weekDays("2026-12-28");
    expect(days).toHaveLength(7);
    expect(days[6]).toBe("2027-01-03");
  });

  it("falls back to Monday without a preference", () => {
    expect(parseWeekStart(undefined)).toBe(1);
    expect(parseWeekStart("0")).toBe(0);
  });
});

describe("nextWeekStart", () => {
  it("follows the week start, from its first day to its last", () => {
    // 2026-08-16 is a Sunday.
    expect(nextWeekStart("2026-08-16", 1)).toBe("2026-08-17");
    expect(nextWeekStart("2026-08-17", 1)).toBe("2026-08-24");
    expect(nextWeekStart("2026-08-16", 0)).toBe("2026-08-23");
    expect(nextWeekStart("2026-08-15", 0)).toBe("2026-08-16");
    expect(nextWeekStart("2026-08-15", 6)).toBe("2026-08-22");
    expect(nextWeekStart("2026-08-14", 6)).toBe("2026-08-15");
  });
});

describe("dedupeWeek", () => {
  const ids = (days: DayTasks[]) => days.map((d) => d.tasks.map((t) => t.id));

  it("lists a rolled-over task under today only", () => {
    const a = task("a", { scheduledDate: "2026-12-28" });
    const week = [day("2026-12-28", a), day("2026-12-30", a, task("b"))];
    const result = dedupeWeek(week, "2026-12-30");
    expect(ids(result)).toEqual([[], ["a", "b"]]);
    // Reordering still needs the complete day.
    expect(result[0].allIds).toEqual(["a"]);
  });

  it("prefers the scheduled day when the task isn't on today", () => {
    const a = task("a", { scheduledDate: "2027-01-01" });
    const week = [day("2026-12-31", a), day("2027-01-01", a)];
    expect(ids(dedupeWeek(week, "2026-12-30"))).toEqual([[], ["a"]]);
  });
});

describe("moveToDay", () => {
  const week = [
    day("2026-12-30", task("a"), task("b")),
    day("2026-12-31", task("c")),
  ];

  it("moves a task between loaded days", () => {
    const [from, to] = moveToDay(week, "a", "2026-12-31");
    expect(from.allIds).toEqual(["b"]);
    expect(to.allIds).toEqual(["c", "a"]);
    expect(to.tasks[1].scheduledDate).toBe("2026-12-31");
  });

  it("drops it when the day isn't loaded", () => {
    const result = moveToDay(week, "a", "2027-01-09");
    expect(result.map((d) => d.allIds)).toEqual([["b"], ["c"]]);
  });
});

describe("swapTasks", () => {
  it("keeps hidden tasks where they are, in both directions", () => {
    const ids = ["a", "hidden", "b", "c"];
    const moved = ["b", "hidden", "a", "c"];
    expect(swapTasks(ids, "a", "b")).toEqual(moved);
    expect(swapTasks(ids, "b", "a")).toEqual(moved);
    expect(swapTasks(["a", "b", "c"], "b", "c")).toEqual(["a", "c", "b"]);
  });
});

describe("widgetTasks", () => {
  it("puts running, then today, then later, then past days", () => {
    const week = [
      day("2026-12-29", task("past")),
      day("2026-12-30", task("today1"), task("today2")),
      day("2026-12-31", task("later"), task("running", { isRunning: true })),
    ];
    expect(widgetTasks(week, "2026-12-30").map((t) => t.task.id)).toEqual([
      "running",
      "today1",
      "today2",
      "later",
      "past",
    ]);
  });

  it("leaves out completed tasks and stops at the limit", () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      task(`t${i}`, { completed: i === 0 }),
    );
    const result = widgetTasks([day("2026-12-30", ...many)], "2026-12-30");
    expect(result).toHaveLength(WIDGET_LIMIT);
    expect(result[0].task.id).toBe("t1");
  });
});
