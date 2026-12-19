import { getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { TweekCalendar, TweekCustomColor, TweekTask } from "../types";
import { addDaysISO, getTodayISO } from "../utils/date-utils";
import { list_calendars, list_colors, list_tasks } from "../utils/tweek-client";
import {
  classifyWidgetError,
  resolveWidgetCalendar,
  WidgetErrorState,
} from "../utils/widget-data";
import {
  setCachedCalendars,
  setCachedColors,
  setCachedTasks,
} from "./useTaskCache";

export type { WidgetErrorState };

export interface WidgetDataSnapshot {
  calendars: TweekCalendar[];
  customColors: TweekCustomColor[];
  activeCalendar: TweekCalendar;
  tasks: TweekTask[];
}

export interface UseWidgetDataOptions {
  preferredCalendar?: string;
  includeSomedayLists?: boolean;
  dateFromOffsetDays?: number;
  dateToOffsetDays?: number;
}

async function fetchWidgetSnapshot(
  widgetCalendarOverride: string,
  defaultCalendarPref: string,
  dateFrom: string,
  dateTo: string,
  includeSomedayLists: boolean,
): Promise<WidgetDataSnapshot> {
  const [fetchedCalendars, fetchedColors] = await Promise.all([
    list_calendars(),
    list_colors(),
  ]);

  setCachedCalendars(fetchedCalendars);
  setCachedColors(fetchedColors);

  const activeCalendar = resolveWidgetCalendar(
    fetchedCalendars,
    widgetCalendarOverride,
    defaultCalendarPref,
  );

  const datedPromise = list_tasks({
    calendarId: activeCalendar.id,
    dateFrom,
    dateTo,
    expand: true,
  });

  const visibleLists = includeSomedayLists
    ? activeCalendar.lists.filter((l) => !l.hidden && !l.webHidden)
    : [];

  const somedayPromises = visibleLists.map((list) =>
    list_tasks({
      calendarId: activeCalendar.id,
      listId: list.id,
      expand: false,
    }),
  );

  const [datedResult, ...somedayResults] = await Promise.all([
    datedPromise,
    ...somedayPromises,
  ]);

  const mergedMap = new Map<string, TweekTask>();
  for (const t of datedResult.data) {
    mergedMap.set(t.id, t);
  }
  for (const sr of somedayResults) {
    for (const t of sr.data) {
      mergedMap.set(t.id, t);
    }
  }

  const tasks = Array.from(mergedMap.values());
  const cacheScope = `${dateFrom}_${dateTo}_${includeSomedayLists ? "withLists" : "datedOnly"}`;
  setCachedTasks(activeCalendar.id, tasks, cacheScope);

  return {
    calendars: fetchedCalendars,
    customColors: fetchedColors,
    activeCalendar,
    tasks,
  };
}

export function useWidgetData(options: UseWidgetDataOptions = {}) {
  const {
    preferredCalendar,
    includeSomedayLists = false,
    dateFromOffsetDays = -14,
    dateToOffsetDays = 21,
  } = options;

  const prefs = getPreferenceValues<Preferences>();
  const todayISO = getTodayISO();
  const dateFrom = addDaysISO(todayISO, dateFromOffsetDays);
  const dateTo = addDaysISO(todayISO, dateToOffsetDays);

  const widgetCalendarOverride = preferredCalendar?.trim() || "";
  const defaultCalendarPref = prefs.defaultCalendar?.trim() || "";

  const {
    data,
    error: rawError,
    isLoading,
    revalidate,
    mutate,
  } = useCachedPromise(
    fetchWidgetSnapshot,
    [
      widgetCalendarOverride,
      defaultCalendarPref,
      dateFrom,
      dateTo,
      includeSomedayLists,
    ],
    {
      keepPreviousData: false,
      // Widgets execute in LaunchType.Background; surface errors in Widget.EmptyState.
      onError: () => {},
    },
  );

  const error = classifyWidgetError(rawError);
  const isConfigError = Boolean(
    error && (error.isAuthError || error.isCalendarOverrideError),
  );
  const usableData = isConfigError ? undefined : data;
  const hasData = Boolean(usableData);
  const isOffline = Boolean(error && usableData);

  return {
    calendars: usableData?.calendars ?? [],
    customColors: usableData?.customColors ?? [],
    activeCalendar: usableData?.activeCalendar,
    tasks: usableData?.tasks ?? [],
    hasData,
    isLoading,
    isOffline,
    error,
    refresh: revalidate,
    mutate,
  };
}
