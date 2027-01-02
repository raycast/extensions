import { getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useCallback } from "react";
import { TweekCalendar, TweekCustomColor, TweekTask } from "../types";
import { addDaysISO, getTodayISO } from "../utils/date-utils";
import { list_calendars, list_colors, list_tasks } from "../utils/tweek-client";
import {
  classifyWidgetError,
  resolveWidgetCalendar,
  WidgetConfigError,
  WidgetErrorState,
} from "../utils/widget-data";
import {
  dedupeInFlight,
  getCachedCalendars,
  getCachedColors,
  getCachedDatedTasks,
  getCachedListTasks,
  invalidateTaskCache,
  markSessionCacheStale,
  setCachedCalendars,
  setCachedColors,
  setCachedDatedTasks,
  setCachedListTasks,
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
  includeDatedTasks?: boolean;
  includeSomedayLists?: boolean;
  somedayListQuery?: string;
  includeColors?: boolean;
  dateFromOffsetDays?: number;
  dateToOffsetDays?: number;
}

const WIDGET_REFRESH_BUDGET_MS = 24_000;
const WIDGET_STAGE_TIMEOUT_MS = 8_000;

export async function fetchWidgetSnapshot(
  widgetCalendarOverride: string,
  defaultCalendarPref: string,
  dateFrom: string,
  dateTo: string,
  includeDatedTasks: boolean,
  includeSomedayLists: boolean,
  somedayListQuery: string,
  includeColors: boolean,
): Promise<WidgetDataSnapshot> {
  // Share a strict 24s budget across all widget refresh stages (below Raycast's 30s limit)
  // and disable per-request retries so slow/failing API calls cannot exhaust the deadline.
  const deadlineAt = Date.now() + WIDGET_REFRESH_BUDGET_MS;
  const stageRequestOptions = () => ({
    timeoutMs: WIDGET_STAGE_TIMEOUT_MS,
    maxRetries: 0,
    deadlineAt,
  });

  // 1. Reuse 6-hour session cache for calendars and custom colors
  const cachedCalendars = getCachedCalendars(false);
  let calendarsFromCache = Boolean(
    cachedCalendars && cachedCalendars.length > 0,
  );
  const reloadCalendars = async () => {
    calendarsFromCache = false;
    return dedupeInFlight("list_calendars_refresh", async () => {
      const fetched = await list_calendars(undefined, stageRequestOptions());
      setCachedCalendars(fetched);
      return fetched;
    });
  };
  const calendarsPromise = calendarsFromCache
    ? Promise.resolve(cachedCalendars!)
    : dedupeInFlight("list_calendars", async () => {
        const fetched = await list_calendars(undefined, stageRequestOptions());
        setCachedCalendars(fetched);
        return fetched;
      });

  const cachedColors = getCachedColors(false);
  const colorsPromise = !includeColors
    ? Promise.resolve(getCachedColors(true) ?? [])
    : cachedColors !== null
      ? Promise.resolve(cachedColors)
      : dedupeInFlight("list_colors", async () => {
          const fetched = await list_colors(undefined, stageRequestOptions());
          setCachedColors(fetched);
          return fetched;
        });

  const [initialCalendars, fetchedColors] = await Promise.all([
    calendarsPromise,
    colorsPromise,
  ]);
  let fetchedCalendars = initialCalendars;

  let activeCalendar: TweekCalendar;
  try {
    activeCalendar = resolveWidgetCalendar(
      fetchedCalendars,
      widgetCalendarOverride,
      defaultCalendarPref,
    );
  } catch (err) {
    if (
      err instanceof WidgetConfigError &&
      err.kind === "calendar_override" &&
      calendarsFromCache
    ) {
      fetchedCalendars = await reloadCalendars();
      activeCalendar = resolveWidgetCalendar(
        fetchedCalendars,
        widgetCalendarOverride,
        defaultCalendarPref,
      );
    } else {
      throw err;
    }
  }

  // 2. Fetch dated tasks only if requested AND not covered by fresh cache
  let datedPromise: Promise<TweekTask[]>;
  if (!includeDatedTasks) {
    datedPromise = Promise.resolve([]);
  } else {
    const cachedDated = getCachedDatedTasks(
      activeCalendar.id,
      dateFrom,
      dateTo,
      false,
    );
    if (cachedDated) {
      datedPromise = Promise.resolve(cachedDated.tasks);
    } else {
      datedPromise = dedupeInFlight(
        `dated_${activeCalendar.id}_${dateFrom}_${dateTo}`,
        async () => {
          const res = await list_tasks(
            {
              calendarId: activeCalendar.id,
              dateFrom,
              dateTo,
              expand: true,
            },
            {},
            undefined,
            stageRequestOptions(),
          );
          setCachedDatedTasks(activeCalendar.id, dateFrom, dateTo, res.data);
          return res.data;
        },
      );
    }
  }

  // 3. Fetch only the needed visible someday lists, reusing per-list cache
  let targetLists = includeSomedayLists
    ? activeCalendar.lists.filter((l) => !l.hidden && !l.webHidden)
    : [];

  const trimmedListQuery = somedayListQuery.trim().toLowerCase();
  if (includeSomedayLists && trimmedListQuery) {
    const findMatchingList = (lists: TweekCalendar["lists"]) =>
      lists.find(
        (l) =>
          l.id.toLowerCase() === trimmedListQuery ||
          l.name.toLowerCase() === trimmedListQuery,
      );

    let matched = findMatchingList(targetLists);
    if (!matched && calendarsFromCache) {
      fetchedCalendars = await reloadCalendars();
      activeCalendar = resolveWidgetCalendar(
        fetchedCalendars,
        widgetCalendarOverride,
        defaultCalendarPref,
      );
      targetLists = activeCalendar.lists.filter(
        (l) => !l.hidden && !l.webHidden,
      );
      matched = findMatchingList(targetLists);
    }
    targetLists = matched ? [matched] : [];
  }

  const somedayPromises = targetLists.map((list) => {
    const cachedList = getCachedListTasks(activeCalendar.id, list.id, false);
    if (cachedList) {
      return Promise.resolve(cachedList.tasks);
    }
    return dedupeInFlight(`list_${activeCalendar.id}_${list.id}`, async () => {
      const res = await list_tasks(
        {
          calendarId: activeCalendar.id,
          listId: list.id,
          expand: false,
        },
        {},
        undefined,
        stageRequestOptions(),
      );
      setCachedListTasks(activeCalendar.id, list.id, res.data);
      return res.data;
    });
  });

  const [datedTasks, ...somedayTaskLists] = await Promise.all([
    datedPromise,
    ...somedayPromises,
  ]);

  const mergedMap = new Map<string, TweekTask>();
  for (const t of datedTasks) {
    mergedMap.set(t.id, t);
  }
  for (const listTasks of somedayTaskLists) {
    for (const t of listTasks) {
      mergedMap.set(t.id, t);
    }
  }

  return {
    calendars: fetchedCalendars,
    customColors: fetchedColors,
    activeCalendar,
    tasks: Array.from(mergedMap.values()),
  };
}

export function useWidgetData(options: UseWidgetDataOptions = {}) {
  const {
    preferredCalendar,
    includeDatedTasks = true,
    includeSomedayLists = false,
    somedayListQuery = "",
    includeColors = true,
    dateFromOffsetDays = -14,
    dateToOffsetDays = 21,
  } = options;

  const prefs = getPreferenceValues<Preferences>();
  const todayISO = getTodayISO();
  const dateFrom = addDaysISO(todayISO, dateFromOffsetDays);
  const dateTo = addDaysISO(todayISO, dateToOffsetDays);

  const widgetCalendarOverride = preferredCalendar?.trim() || "";
  const defaultCalendarPref = prefs.defaultCalendar?.trim() || "";
  const normalizedListQuery = somedayListQuery.trim();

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
      includeDatedTasks,
      includeSomedayLists,
      normalizedListQuery,
      includeColors,
    ],
    {
      keepPreviousData: false,
      // Widgets execute in LaunchType.Background; surface errors in Widget.EmptyState.
      onError: () => {},
    },
  );

  const refresh = useCallback(() => {
    // Mark only metadata this widget fetches as stale so offline fallbacks
    // survive failed refreshes and widgets with includeColors: false never
    // wipe custom colors cached for Dashboard/Create Task.
    markSessionCacheStale({ calendars: true, colors: includeColors });
    invalidateTaskCache(data?.activeCalendar.id);
    revalidate();
  }, [data?.activeCalendar.id, includeColors, revalidate]);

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
    refresh,
    mutate,
  };
}
