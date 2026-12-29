import { addDays } from "./days";
import { type CarryMode, type DayKey, isClosed, type Task, type TaskStatus } from "./model";

const RANK: Record<TaskStatus, number> = { doing: 0, todo: 1, blocked: 2, waiting: 3, done: 4, dropped: 5 };

/** Started work first, then what slipped most, then the oldest. */
export const byRank = (a: Task, b: Task) =>
  RANK[a.status] - RANK[b.status] || b.slip - a.slip || a.createdAt.localeCompare(b.createdAt);

const byDay = (a: Task, b: Task) => (a.day ?? "").localeCompare(b.day ?? "");

export interface TodayPlan {
  readonly doing: ReadonlyArray<Task>;
  readonly todo: ReadonlyArray<Task>;
  /** Blocked, or waiting on someone else. */
  readonly parked: ReadonlyArray<Task>;
  /** Left over from earlier days, to decide on. Always empty in "auto" mode, where they count as today's. */
  readonly leftover: ReadonlyArray<Task>;
  readonly inbox: ReadonlyArray<Task>;
  /** Open tasks of the next seven days. */
  readonly week: ReadonlyArray<Task>;
  /** Open tasks further out. */
  readonly later: ReadonlyArray<Task>;
  readonly done: ReadonlyArray<Task>;
}

/** How the Today screen sorts tasks, wherever it is shown. */
export const planToday = (tasks: ReadonlyArray<Task>, today: DayKey, carryMode: CarryMode): TodayPlan => {
  const open = tasks.filter((t) => !isClosed(t.status));
  const past = open.filter((t) => t.day !== null && t.day < today).sort(byRank);
  const now = open
    .filter((t) => t.day === today || (carryMode === "auto" && t.day !== null && t.day < today))
    .sort(byRank);
  const ahead = open.filter((t) => t.day !== null && t.day > today).sort((a, b) => byDay(a, b) || byRank(a, b));
  const lastDay = addDays(today, 7);
  return {
    doing: now.filter((t) => t.status === "doing"),
    todo: now.filter((t) => t.status === "todo"),
    parked: now.filter((t) => t.status === "waiting" || t.status === "blocked"),
    leftover: carryMode === "tray" ? past : [],
    inbox: open.filter((t) => t.day === null).sort(byRank),
    week: ahead.filter((t) => t.day! <= lastDay),
    later: ahead.filter((t) => t.day! > lastDay),
    done: tasks.filter((t) => t.status === "done" && (t.doneOn === today || t.day === today)),
  };
};
