import {
  TodayWidgetScope,
  TweekCalendar,
  TweekTask,
  WeekStartPreference,
} from "../types";
import {
  addDaysISO,
  getTodayISO,
  isInCurrentWeek,
  isOverdue,
} from "./date-utils";
import { TweekApiError } from "./tweek-client";

export const MAX_WIDGET_ITEMS = 12;

export interface WidgetErrorState {
  title: string;
  subtitle: string;
  isAuthError: boolean;
  isCalendarOverrideError: boolean;
}

export class WidgetConfigError extends Error {
  public readonly title: string;
  public readonly subtitle: string;
  public readonly kind: "calendar_override" | "no_calendars";

  constructor(
    title: string,
    subtitle: string,
    kind: "calendar_override" | "no_calendars",
  ) {
    super(`${title}: ${subtitle}`);
    this.name = "WidgetConfigError";
    this.title = title;
    this.subtitle = subtitle;
    this.kind = kind;
  }
}

export function resolveWidgetCalendar(
  calendars: TweekCalendar[],
  widgetCalendarOverride?: string,
  extensionDefaultCalendar?: string,
): TweekCalendar {
  if (calendars.length === 0) {
    throw new WidgetConfigError(
      "No Tweek Calendars Found",
      "Create a calendar in Tweek to see tasks here.",
      "no_calendars",
    );
  }

  const trimmedOverride = widgetCalendarOverride?.trim();
  if (trimmedOverride) {
    const query = trimmedOverride.toLowerCase();
    const matched = calendars.find(
      (c) => c.id.toLowerCase() === query || c.name.toLowerCase() === query,
    );
    if (!matched) {
      throw new WidgetConfigError(
        "Calendar Not Found",
        `No calendar matching "${trimmedOverride}" was found. Configure the widget to choose another calendar.`,
        "calendar_override",
      );
    }
    return matched;
  }

  const trimmedDefault = extensionDefaultCalendar?.trim();
  if (trimmedDefault) {
    const query = trimmedDefault.toLowerCase();
    const matched = calendars.find(
      (c) => c.id.toLowerCase() === query || c.name.toLowerCase() === query,
    );
    if (matched) return matched;
  }

  return calendars.find((c) => c.isDefault) || calendars[0];
}

export function classifyWidgetError(err: unknown): WidgetErrorState | null {
  if (!err) return null;

  if (err instanceof WidgetConfigError) {
    return {
      title: err.title,
      subtitle: err.subtitle,
      isAuthError: false,
      isCalendarOverrideError: err.kind === "calendar_override",
    };
  }

  const isAuthError = err instanceof TweekApiError && err.isUnauthorized;
  const message =
    err instanceof Error ? err.message : "Failed to load Tweek data.";

  return {
    title: isAuthError ? "Tweek API Key Required" : "Unable to Load Tweek",
    subtitle: isAuthError
      ? "Open extension preferences to set your Personal API Key."
      : message,
    isAuthError,
    isCalendarOverrideError: false,
  };
}

export function shouldHideCompletedOnLaunch(
  hideCompletedPref: boolean,
  tasks: TweekTask[],
  initialSelectedTaskId?: string,
): boolean {
  if (!hideCompletedPref) return false;
  if (!initialSelectedTaskId) return true;
  const target = tasks.find((t) => t.id === initialSelectedTaskId);
  return target?.done ? false : true;
}

export interface TodayWidgetSelectOptions {
  scope?: TodayWidgetScope;
  showCompleted?: boolean;
  weekStartsOn?: WeekStartPreference;
  referenceDate?: Date;
}

function hasColorBadge(task: TweekTask): boolean {
  return Boolean(task.color && task.color !== "blank");
}

export function selectTodayWidgetTasks(
  tasks: TweekTask[],
  options: TodayWidgetSelectOptions = {},
): TweekTask[] {
  const {
    scope = "today_and_overdue",
    showCompleted = false,
    weekStartsOn = "Monday",
    referenceDate = new Date(),
  } = options;

  const todayISO = getTodayISO(referenceDate);
  const upcomingEndISO = addDaysISO(todayISO, 6);

  const filtered = tasks.filter((task) => {
    if (task.deleted || !task.date) {
      return false;
    }

    if (task.done) {
      if (!showCompleted) {
        return false;
      }
      if (scope === "today_only" || scope === "today_and_overdue") {
        return task.date === todayISO;
      }
      if (scope === "this_week") {
        return isInCurrentWeek(task.date, weekStartsOn, referenceDate);
      }
      return task.date >= todayISO && task.date <= upcomingEndISO;
    }

    if (scope === "today_only") {
      return task.date === todayISO;
    }
    if (scope === "today_and_overdue") {
      return task.date <= todayISO;
    }
    if (scope === "this_week") {
      return (
        task.date < todayISO ||
        isInCurrentWeek(task.date, weekStartsOn, referenceDate)
      );
    }
    return task.date <= upcomingEndISO;
  });

  filtered.sort((a, b) => {
    if (a.done !== b.done) {
      return a.done ? 1 : -1;
    }
    const dateA = a.date || "";
    const dateB = b.date || "";
    if (dateA !== dateB) {
      return dateA.localeCompare(dateB);
    }
    const badgeA = hasColorBadge(a) ? 0 : 1;
    const badgeB = hasColorBadge(b) ? 0 : 1;
    if (badgeA !== badgeB) {
      return badgeA - badgeB;
    }
    return a.text.localeCompare(b.text);
  });

  return filtered.slice(0, MAX_WIDGET_ITEMS);
}

export interface WidgetOverviewStats {
  todayTotal: number;
  todayCompleted: number;
  todayPending: number;
  todayFraction: number;
  weekTotal: number;
  weekCompleted: number;
  weekPending: number;
  weekFraction: number;
  overdueCount: number;
  somedayPendingCount: number;
}

export function computeWidgetOverviewStats(
  tasks: TweekTask[],
  options: {
    weekStartsOn?: WeekStartPreference;
    referenceDate?: Date;
  } = {},
): WidgetOverviewStats {
  const { weekStartsOn = "Monday", referenceDate = new Date() } = options;
  const todayISO = getTodayISO(referenceDate);

  let todayTotal = 0;
  let todayCompleted = 0;
  let weekTotal = 0;
  let weekCompleted = 0;
  let overdueCount = 0;
  let somedayPendingCount = 0;

  for (const task of tasks) {
    if (task.deleted) continue;

    if (task.date === todayISO) {
      todayTotal += 1;
      if (task.done) todayCompleted += 1;
    }

    if (isInCurrentWeek(task.date, weekStartsOn, referenceDate)) {
      weekTotal += 1;
      if (task.done) weekCompleted += 1;
    }

    if (isOverdue(task.date, task.done, referenceDate)) {
      overdueCount += 1;
    }

    if (!task.date && !task.done) {
      somedayPendingCount += 1;
    }
  }

  return {
    todayTotal,
    todayCompleted,
    todayPending: todayTotal - todayCompleted,
    todayFraction: todayTotal > 0 ? todayCompleted / todayTotal : 0,
    weekTotal,
    weekCompleted,
    weekPending: weekTotal - weekCompleted,
    weekFraction: weekTotal > 0 ? weekCompleted / weekTotal : 0,
    overdueCount,
    somedayPendingCount,
  };
}

export interface SomedayWidgetItem {
  task: TweekTask;
  listName: string;
}

export function selectSomedayWidgetTasks(
  tasks: TweekTask[],
  calendar?: TweekCalendar,
  options: { somedayListQuery?: string } = {},
): SomedayWidgetItem[] {
  const visibleLists = (calendar?.lists || []).filter(
    (l) => !l.hidden && !l.webHidden,
  );
  const listNameById = new Map(visibleLists.map((l) => [l.id, l.name]));

  const query = options.somedayListQuery?.trim().toLowerCase() || "";
  let targetListId: string | undefined;
  if (query) {
    const matched = visibleLists.find(
      (l) => l.id.toLowerCase() === query || l.name.toLowerCase() === query,
    );
    if (!matched) {
      return [];
    }
    targetListId = matched.id;
  }

  const items: SomedayWidgetItem[] = [];
  for (const task of tasks) {
    if (task.deleted || task.done || task.date) continue;

    if (targetListId) {
      if (task.listId !== targetListId) continue;
    } else if (visibleLists.length > 0) {
      if (!task.listId || !listNameById.has(task.listId)) continue;
    } else if (!task.listId) {
      continue;
    }

    const listName =
      (task.listId ? listNameById.get(task.listId) : undefined) || "Someday";
    items.push({ task, listName });
  }

  items.sort((a, b) => {
    const badgeA = hasColorBadge(a.task) ? 0 : 1;
    const badgeB = hasColorBadge(b.task) ? 0 : 1;
    if (badgeA !== badgeB) {
      return badgeA - badgeB;
    }
    return 0;
  });

  return items.slice(0, MAX_WIDGET_ITEMS);
}

export interface ActivityTrendSeries {
  dailyGoal: number;
  completed14dPoints: number[];
  totalCompleted14d: number;
  completionRate14dPoints: Array<number | null>;
  averageCompletionRate14d: number | null;
  upcoming7dPoints: number[];
  totalUpcoming7d: number;
  pendingUpcoming7d: number;
  todayTotal: number;
}

export function parseDailyGoal(rawGoal?: number | string): number {
  if (rawGoal === undefined || rawGoal === null) return 5;
  if (typeof rawGoal === "number") {
    return Number.isFinite(rawGoal) && rawGoal >= 0 ? Math.floor(rawGoal) : 5;
  }
  const trimmed = rawGoal.trim();
  if (!trimmed) return 5;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return 5;
  return Math.floor(parsed);
}

export function computeActivityTrendSeries(
  tasks: TweekTask[],
  options: { dailyGoal?: number | string; referenceDate?: Date } = {},
): ActivityTrendSeries {
  const { dailyGoal: rawGoal, referenceDate = new Date() } = options;
  const dailyGoal = parseDailyGoal(rawGoal);
  const todayISO = getTodayISO(referenceDate);

  const countsByDate = new Map<
    string,
    { total: number; completed: number; pending: number }
  >();

  for (const task of tasks) {
    if (task.deleted || !task.date) continue;
    const entry = countsByDate.get(task.date) || {
      total: 0,
      completed: 0,
      pending: 0,
    };
    entry.total += 1;
    if (task.done) {
      entry.completed += 1;
    } else {
      entry.pending += 1;
    }
    countsByDate.set(task.date, entry);
  }

  const completed14dPoints: number[] = [];
  const completionRate14dPoints: Array<number | null> = [];
  let totalCompleted14d = 0;
  let totalScheduled14d = 0;

  for (let offset = -13; offset <= 0; offset++) {
    const dayISO = addDaysISO(todayISO, offset);
    const stats = countsByDate.get(dayISO);
    const completed = stats ? stats.completed : 0;
    const total = stats ? stats.total : 0;

    completed14dPoints.push(completed);
    totalCompleted14d += completed;
    totalScheduled14d += total;
    completionRate14dPoints.push(
      total > 0 ? Math.round((completed / total) * 100) : null,
    );
  }

  const averageCompletionRate14d =
    totalScheduled14d > 0
      ? Math.round((totalCompleted14d / totalScheduled14d) * 100)
      : null;

  const upcoming7dPoints: number[] = [];
  let totalUpcoming7d = 0;
  let pendingUpcoming7d = 0;

  for (let offset = 0; offset < 7; offset++) {
    const dayISO = addDaysISO(todayISO, offset);
    const stats = countsByDate.get(dayISO);
    const total = stats ? stats.total : 0;
    const pending = stats ? stats.pending : 0;
    upcoming7dPoints.push(total);
    totalUpcoming7d += total;
    pendingUpcoming7d += pending;
  }

  const todayTotal = countsByDate.get(todayISO)?.total ?? 0;

  return {
    dailyGoal,
    completed14dPoints,
    totalCompleted14d,
    completionRate14dPoints,
    averageCompletionRate14d,
    upcoming7dPoints,
    totalUpcoming7d,
    pendingUpcoming7d,
    todayTotal,
  };
}
