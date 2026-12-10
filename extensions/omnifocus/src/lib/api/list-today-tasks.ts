import { executeScript } from "../utils/executeScript";

/** "due" is Forecast's Today: due, planned or tagged for today, plus anything overdue. */
export type TodayFilter = "dueAndFlagged" | "due" | "flagged" | "inbox";

export type TodayOptions = {
  filter: TodayFilter;
  /** At most this many tasks are returned. */
  limit: number;
  /**
   * Leaves out tasks overdue for longer than this many days, flagged or not, unless they're planned or tagged for
   * today. `null` keeps them all.
   */
  overdueDays: number | null;
  /** Also treats tasks due within OmniFocus's Due Soon setting as due, not just tasks due today. */
  includeDueSoon: boolean;
};

/** Why a task is listed, most urgent first. A task gets the first that applies. */
export type TodayStatus = "overdue" | "dueToday" | "dueSoon" | "planned" | "tagged" | "flagged" | "inbox";

export type TodayTask = {
  id: string;
  name: string;
  status: TodayStatus;
  flagged: boolean;
  dueDate: string | null;
  plannedDate: string | null;
  projectName: string | null;
};

export type TodayTasks = {
  /** False when OmniFocus isn't open. The script checks first, so it never launches OmniFocus. */
  isRunning: boolean;
  tasks: TodayTask[];
};

export function overdueDaysFromPreference(overdueLimit?: string) {
  const days = Number(overdueLimit);
  return Number.isFinite(days) && days > 0 ? days : null;
}

/**
 * Lists the remaining tasks for today, flagged tasks or inbox tasks, depending on `filter`. Today matches
 * OmniFocus's Forecast: tasks due today (or soon, with `includeDueSoon`), planned for today, or tagged with the
 * Forecast tag, plus overdue tasks and tasks planned for earlier days. Today's tasks come first, then past ones
 * (most recent first), then other flagged ones. Like `listAllTasks`, this doesn't change what the OmniFocus window
 * shows, so it's safe to run in the background.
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
  const now = new Date();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  const oldest = overdueDays === null ? null : new Date(startOfToday.getTime() - overdueDays * 24 * 60 * 60 * 1000);

  const isRemaining = (task) =>
    task.taskStatus !== Task.Status.Completed && task.taskStatus !== Task.Status.Dropped;
  // effectiveFlagged also covers tasks inside a flagged project or action group, which OmniFocus treats as flagged.
  // Deferred (blocked) flagged tasks aren't actionable yet, so they're left out, as in OmniFocus's Flagged perspective.
  const isFlagged = (task) => task.effectiveFlagged && task.taskStatus !== Task.Status.Blocked;
  // The tag whose tasks Forecast shows as today, set in Forecast's view options. Null when none is set.
  const forecastTag = Tag.forecastTag;
  // Planned dates need OmniFocus 4.7+ and a migrated database; without them, reading one throws.
  let hasPlannedDates = true;
  const plannedDateOf = (task) => {
    if (!hasPlannedDates) {
      return null;
    }
    try {
      return task.plannedDate;
    } catch (e) {
      hasPlannedDates = false;
      return null;
    }
  };

  // Where a task falls in Forecast: "today" (due, planned or tagged for today), "past" (overdue or planned for an
  // earlier day, with that date) or null. The cheap date checks come before reading tags or the status.
  const forecastOf = (task) => {
    const due = task.dueDate;
    const planned = plannedDateOf(task);
    const dueToday =
      due !== null &&
      due >= startOfToday &&
      (due <= endOfToday || (includeDueSoon && task.taskStatus === Task.Status.DueSoon));
    const plannedToday = planned !== null && planned >= startOfToday && planned <= endOfToday;
    const tagged = forecastTag !== null && task.tags.includes(forecastTag);
    if (dueToday || plannedToday || tagged) {
      const dates = [dueToday ? due : null, plannedToday ? planned : null].filter(Boolean);
      return { group: 0, date: dates.length ? Math.min(...dates.map(Number)) : Infinity };
    }
    const pastDates = [due, planned].filter((date) => date !== null && date < startOfToday);
    return pastDates.length ? { group: 1, date: Math.max(...pastDates.map(Number)) } : null;
  };

  const statusOf = (task, planned) => {
    const due = task.dueDate;
    if (due !== null && due < now) {
      return "overdue";
    }
    if (due !== null && due <= endOfToday) {
      return "dueToday";
    }
    if (due !== null && includeDueSoon && task.taskStatus === Task.Status.DueSoon) {
      return "dueSoon";
    }
    if (planned !== null && planned <= endOfToday) {
      return "planned";
    }
    if (forecastTag !== null && task.tags.includes(forecastTag)) {
      return "tagged";
    }
    return task.effectiveFlagged ? "flagged" : "inbox";
  };

  const toResult = (task) => {
    const planned = plannedDateOf(task);
    const project = task.containingProject;
    return {
      id: task.id.primaryKey,
      name: task.name,
      status: statusOf(task, planned),
      flagged: task.effectiveFlagged,
      dueDate: iso(task.dueDate),
      plannedDate: iso(planned),
      projectName: project ? project.name : null,
    };
  };

  // The inbox is listed in OmniFocus's order, without the overdue limit: every item there still needs sorting.
  if (filter === "inbox") {
    return JSON.stringify({ isRunning: true, tasks: inbox.filter(isRemaining).slice(0, limit).map(toResult) });
  }

  const found = [];
  for (const task of flattenedTasks) {
    const forecast = forecastOf(task);
    const listed =
      filter === "due" ? forecast !== null : filter === "flagged" ? isFlagged(task) : forecast !== null || isFlagged(task);
    if (!listed || !isRemaining(task)) {
      continue;
    }
    // Long-overdue tasks are left out, flagged or not, so they don't fill the card. Only past (group 1) tasks are
    // checked: a task planned or tagged for today was chosen for today, so it stays however overdue it is, as in Forecast.
    if (forecast !== null && forecast.group === 1 && oldest !== null && forecast.date < oldest.getTime()) {
      continue;
    }
    found.push({ task, group: forecast ? forecast.group : 2, date: forecast ? forecast.date : 0 });
  }
  // Today's tasks first, earliest first; then past ones, most recent first; then other flagged ones, in OmniFocus order.
  // Compares instead of subtracting: today's tasks without a date sort at Infinity, and Infinity - Infinity is NaN.
  const compare = (x, y) => (x === y ? 0 : x < y ? -1 : 1);
  found.sort((a, b) =>
    a.group !== b.group ? a.group - b.group : a.group === 0 ? compare(a.date, b.date) : compare(b.date, a.date),
  );

  return JSON.stringify({ isRunning: true, tasks: found.slice(0, limit).map((entry) => toResult(entry.task)) });
}

return omnifocus.evaluateJavascript("(" + readTodayTasks.toString() + ")(" + JSON.stringify(args.options) + ")");
`,
    { options },
  );

  return JSON.parse(result) as TodayTasks;
}
