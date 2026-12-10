import { OmniFocusTask } from "../types/task";
import { executeScript } from "../utils/executeScript";

export type TodayFilter = "dueAndFlagged" | "due" | "flagged";

export type TodayOptions = {
  filter: TodayFilter;
  /** At most this many tasks are returned. */
  limit: number;
  /** Leaves out tasks overdue for longer than this many days, flagged or not. `null` keeps them all. */
  overdueDays: number | null;
  /** Also treats tasks due within OmniFocus's Due Soon setting as due, not just tasks due today. */
  includeDueSoon: boolean;
};

export type TodayTasks = {
  /** False when OmniFocus isn't open. The script checks first, so it never launches OmniFocus. */
  isRunning: boolean;
  tasks: OmniFocusTask[];
};

export function overdueDaysFromPreference(overdueLimit?: string) {
  const days = Number(overdueLimit);
  return Number.isFinite(days) && days > 0 ? days : null;
}

/**
 * Lists the remaining tasks that are due (overdue, due today, or due soon with `includeDueSoon`) or flagged,
 * depending on `filter`: upcoming tasks first, then overdue ones (most recent first), then flagged ones. Like
 * `listAllTasks`, this doesn't change what the OmniFocus window shows, so it's safe to run in the background.
 */
export async function listTodayTasks(options: TodayOptions): Promise<TodayTasks> {
  const result = await executeScript<string>(
    `
const omnifocus = Application("OmniFocus");
// Checking running() doesn't launch the app; reading anything else from it would.
if (!omnifocus.running()) {
  return JSON.stringify({ isRunning: false, tasks: [] });
}

function readTodayTasks(options) {
  const { filter, limit, overdueDays, includeDueSoon } = options;
  const iso = (date) => (date ? date.toISOString() : null);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  const oldestDue = overdueDays === null ? null : new Date(startOfToday.getTime() - overdueDays * 24 * 60 * 60 * 1000);

  const isRemaining = (task) =>
    task.taskStatus !== Task.Status.Completed && task.taskStatus !== Task.Status.Dropped;
  const isDue = (task) => {
    const due = task.dueDate;
    if (!due) {
      return false;
    }
    return due <= endOfToday || (includeDueSoon && task.taskStatus === Task.Status.DueSoon);
  };
  // Deferred (blocked) flagged tasks aren't actionable yet, so they're left out, as in OmniFocus's Flagged perspective.
  const isFlagged = (task) => task.flagged && task.taskStatus !== Task.Status.Blocked;
  const isTooOld = (task) => oldestDue !== null && task.dueDate !== null && task.dueDate < oldestDue;

  const matches = (task) =>
    filter === "due" ? isDue(task) : filter === "flagged" ? isFlagged(task) : isDue(task) || isFlagged(task);
  // The cheap due date and flag checks go first; taskStatus is slower to read.
  const found = flattenedTasks.filter((task) => matches(task) && !isTooOld(task) && isRemaining(task));
  // Tasks due today or soon first, earliest first; then overdue ones, most recent first, so long-overdue tasks
  // don't fill the card; then flagged tasks that aren't due, in OmniFocus order.
  const group = (task) => (!isDue(task) ? 2 : task.dueDate >= startOfToday ? 0 : 1);
  found.sort((a, b) => {
    const ga = group(a);
    const gb = group(b);
    if (ga !== gb) {
      return ga - gb;
    }
    if (ga === 0) {
      return a.dueDate - b.dueDate;
    }
    return ga === 1 ? b.dueDate - a.dueDate : 0;
  });

  const tasks = found.slice(0, limit).map((task) => {
    const project = task.containingProject;
    return {
      id: task.id.primaryKey,
      name: task.name,
      flagged: task.flagged,
      dueDate: iso(task.dueDate),
      dropped: false,
      completed: false,
      tags: task.tags.map((tag) => tag.name),
      projectName: project ? project.name : null,
    };
  });
  return JSON.stringify({ isRunning: true, tasks });
}

return omnifocus.evaluateJavascript("(" + readTodayTasks.toString() + ")(" + JSON.stringify(args.options) + ")");
`,
    { options },
  );

  return JSON.parse(result) as TodayTasks;
}
